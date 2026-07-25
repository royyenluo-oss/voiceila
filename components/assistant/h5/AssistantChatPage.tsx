"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ASSISTANT_SHORTCUTS,
  initialChatState,
  promptForShortcut,
  reduceChatOnUserMessage,
  type AssistantShortcutId,
  type ChatMessage,
  type ChatSessionState,
  type SalesCandidateSnapshot,
} from "@/lib/assistant/chat-flows";
import {
  narrowSalesHits,
  parseSalesUtterance,
  resolveSalesHits,
  type SalesInventoryHit,
} from "@/lib/assistant/sales-resolve";
import { H5IconKeyboard, H5IconSpeaker } from "@/components/layout/H5TabIcons";
import { useCurrentStore } from "@/hooks/useCurrentStore";
import {
  createH5VoiceRecorder,
  micHelpMessage,
  pcmToBase64,
  type H5VoiceRecorder,
} from "@/hooks/useH5VoiceRecorder";
import { merchantNavigate } from "@/lib/miniprogram-bridge";
import "./assistant-chat.css";

const STORAGE_KEY = "voiceila_assistant_chat_v1";

function loadPersistedState(): ChatSessionState {
  if (typeof window === "undefined") return initialChatState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialChatState();
    const parsed = JSON.parse(raw) as ChatSessionState;
    if (!parsed?.messages || !Array.isArray(parsed.messages) || parsed.messages.length === 0) {
      return initialChatState();
    }
    return {
      pendingIntent: parsed.pendingIntent ?? null,
      messages: parsed.messages,
      salesCandidates: parsed.salesCandidates,
      salesQty: parsed.salesQty,
    };
  } catch {
    return initialChatState();
  }
}

function toHits(rows: unknown[]): SalesInventoryHit[] {
  return rows.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: String(row.id ?? ""),
      product_code: String(row.product_code ?? ""),
      style: String(row.style ?? ""),
      color: String(row.color ?? ""),
      size: String(row.size ?? ""),
      current_stock: Number(row.current_stock) || 0,
      sale_price: Number(row.sale_price) || 0,
    };
  }).filter((i) => i.id);
}

function choiceLabel(item: SalesInventoryHit): string {
  const name = item.style || item.product_code;
  return `${name} · ${item.color}/${item.size} · 库存${item.current_stock}`;
}

function openSalesOrder(itemId: string, qty: number, router: ReturnType<typeof useRouter>) {
  const q = Math.max(1, Math.min(99, qty || 1));
  merchantNavigate(`/dashboard?addId=${encodeURIComponent(itemId)}&qty=${q}`, router);
}

export function AssistantChatPage() {
  const router = useRouter();
  const { storeId } = useCurrentStore();
  const [state, setState] = useState<ChatSessionState>(initialChatState);
  const [hydrated, setHydrated] = useState(false);
  const [input, setInput] = useState("");
  const [inputMode, setInputMode] = useState<"text" | "voice">("text");
  const [holding, setHolding] = useState(false);
  const [asrBusy, setAsrBusy] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<H5VoiceRecorder | null>(null);
  const holdLockRef = useRef(false);

  useEffect(() => {
    setState(loadPersistedState());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* ignore quota */
    }
  }, [state, hydrated]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [state.messages.length]);

  const applySalesResult = useCallback(
    (hits: SalesInventoryHit[], queryText: string, qty: number) => {
      const { query } = parseSalesUtterance(queryText);
      const resolved = resolveSalesHits(query || queryText, qty, hits);

      if (resolved.kind === "empty") {
        setState((prev) => ({
          ...prev,
          pendingIntent: "sales",
          salesCandidates: undefined,
          salesQty: undefined,
          messages: [
            ...prev.messages.slice(0, -1),
            {
              id: `empty-${Date.now()}`,
              role: "assistant",
              text: `没找到「${queryText}」的在库商品。可以说货号、款名或颜色尺码再试，例如「AI009」或「套装 黑 M」。`,
            },
          ],
        }));
        return;
      }

      if (resolved.kind === "single") {
        const item = resolved.item;
        setState((prev) => ({
          ...prev,
          pendingIntent: null,
          salesCandidates: undefined,
          salesQty: undefined,
          messages: [
            ...prev.messages.slice(0, -1),
            {
              id: `ok-${Date.now()}`,
              role: "assistant",
              text: `已匹配「${item.style || item.product_code} ${item.color}/${item.size}」×${resolved.qty}，正在帮你加入开单…`,
              action: {
                label: "打开开单页",
                href: `/dashboard?addId=${encodeURIComponent(item.id)}&qty=${resolved.qty}`,
              },
            },
          ],
        }));
        openSalesOrder(item.id, resolved.qty, router);
        return;
      }

      const choices = resolved.items.map((i) => ({ id: i.id, label: choiceLabel(i) }));
      setState((prev) => ({
        ...prev,
        pendingIntent: "sales",
        salesCandidates: resolved.items,
        salesQty: resolved.qty,
        messages: [
          ...prev.messages.slice(0, -1),
          {
            id: `multi-${Date.now()}`,
            role: "assistant",
            text: resolved.hint,
            choices,
          },
        ],
      }));
    },
    [router]
  );

  const resolveSales = useCallback(
    async (rawQuery: string, existing?: SalesCandidateSnapshot[], existingQty?: number) => {
      if (!storeId) {
        setState((prev) => ({
          ...prev,
          messages: [
            ...prev.messages.slice(0, -1),
            {
              id: `nostore-${Date.now()}`,
              role: "assistant",
              text: "还没选中门店，请先在开单页确认当前店铺后再试。",
            },
          ],
        }));
        return;
      }

      const { query, qty: parsedQty } = parseSalesUtterance(rawQuery);
      const qty = existingQty && existingQty > 0 ? existingQty : parsedQty;

      // 已有候选时优先本地收窄，不必再搜
      if (existing && existing.length > 0) {
        const narrowed = narrowSalesHits(existing, rawQuery);
        if (narrowed.length === 0) {
          setState((prev) => ({
            ...prev,
            pendingIntent: "sales",
            messages: [
              ...prev.messages.slice(0, -1),
              {
                id: `narrow-miss-${Date.now()}`,
                role: "assistant",
                text: `在候选里没匹配到「${rawQuery}」。请再说颜色/尺码，或点下方选项。`,
                choices: existing.map((i) => ({ id: i.id, label: choiceLabel(i) })),
              },
            ],
          }));
          return;
        }
        applySalesResult(narrowed, rawQuery, qty);
        return;
      }

      try {
        const res = await fetch(
          `/api/inventory/search?storeId=${encodeURIComponent(storeId)}&q=${encodeURIComponent(query)}&inStock=1`,
          { credentials: "include" }
        );
        const j = (await res.json()) as { ok?: boolean; items?: unknown[] };
        const hits = toHits(j.items ?? []);
        applySalesResult(hits, rawQuery, qty);
      } catch {
        setState((prev) => ({
          ...prev,
          messages: [
            ...prev.messages.slice(0, -1),
            {
              id: `err-${Date.now()}`,
              role: "assistant",
              text: "库存查询失败，请检查网络后重试。",
            },
          ],
        }));
      }
    },
    [applySalesResult, storeId]
  );

  const sendText = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text) return;
      setInput("");

      setState((prev) => {
        // 点选补全前若已有候选，先走收窄
        if (prev.pendingIntent === "sales" && prev.salesCandidates?.length) {
          const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", text };
          const searching: ChatMessage = {
            id: `search-${Date.now()}`,
            role: "assistant",
            text: "收到补充信息，正在帮你匹配…",
          };
          window.setTimeout(() => {
            void resolveSales(text, prev.salesCandidates, prev.salesQty);
          }, 0);
          return {
            ...prev,
            messages: [...prev.messages, userMsg, searching],
          };
        }

        const { state: next, resolveSalesQuery } = reduceChatOnUserMessage(prev, text);
        if (resolveSalesQuery) {
          window.setTimeout(() => {
            void resolveSales(resolveSalesQuery, next.salesCandidates, next.salesQty);
          }, 0);
        }
        return next;
      });
    },
    [resolveSales]
  );

  function onShortcut(id: AssistantShortcutId) {
    const prompt = promptForShortcut(id);
    setInput(prompt);
    setInputMode("text");
  }

  function onPickChoice(id: string) {
    const item = state.salesCandidates?.find((c) => c.id === id);
    const qty = state.salesQty ?? 1;
    if (!item) return;
    setState((prev) => ({
      ...prev,
      pendingIntent: null,
      salesCandidates: undefined,
      salesQty: undefined,
      messages: [
        ...prev.messages,
        { id: `u-${Date.now()}`, role: "user", text: choiceLabel(item) },
        {
          id: `ok-${Date.now()}`,
          role: "assistant",
          text: `已选择「${item.style || item.product_code} ${item.color}/${item.size}」×${qty}，正在帮你加入开单…`,
          action: {
            label: "打开开单页",
            href: `/dashboard?addId=${encodeURIComponent(item.id)}&qty=${qty}`,
          },
        },
      ],
    }));
    openSalesOrder(item.id, qty, router);
  }

  async function startHold() {
    if (asrBusy || holdLockRef.current) return;
    holdLockRef.current = true;
    try {
      if (!recorderRef.current) recorderRef.current = createH5VoiceRecorder();
      await recorderRef.current.start(() => {});
      setHolding(true);
    } catch (e) {
      holdLockRef.current = false;
      const name = e instanceof Error ? e.name : "MIC_DENIED";
      setState((prev) => ({
        ...prev,
        messages: [
          ...prev.messages,
          {
            id: `mic-${Date.now()}`,
            role: "assistant",
            text: micHelpMessage(name),
          },
        ],
      }));
    }
  }

  async function endHold() {
    if (!holdLockRef.current && !holding) return;
    const rec = recorderRef.current;
    setHolding(false);
    holdLockRef.current = false;
    if (!rec) return;
    setAsrBusy(true);
    try {
      const { pcm } = await rec.stop();
      if (!pcm || pcm.byteLength < 800) {
        setState((prev) => ({
          ...prev,
          messages: [
            ...prev.messages,
            {
              id: `empty-voice-${Date.now()}`,
              role: "assistant",
              text: micHelpMessage("MIC_EMPTY"),
            },
          ],
        }));
        return;
      }
      const audioBase64 = pcmToBase64(pcm);
      const res = await fetch("/api/asr/transcribe", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audioBase64, format: "pcm", rate: 16000 }),
      });
      const j = (await res.json()) as { ok?: boolean; text?: string; error?: string };
      const text = String(j.text ?? "").trim();
      if (text) sendText(text);
      else {
        setState((prev) => ({
          ...prev,
          messages: [
            ...prev.messages,
            {
              id: `asr-${Date.now()}`,
              role: "assistant",
              text: j.error || "没听清，请再按住说一次，或切键盘打字。",
            },
          ],
        }));
      }
    } catch {
      setState((prev) => ({
        ...prev,
        messages: [
          ...prev.messages,
          {
            id: `asr-err-${Date.now()}`,
            role: "assistant",
            text: "语音识别失败，请检查网络后重试，或切键盘打字。",
          },
        ],
      }));
    } finally {
      setAsrBusy(false);
    }
  }

  function cancelHold() {
    recorderRef.current?.cancel();
    setHolding(false);
    holdLockRef.current = false;
  }

  if (!hydrated) {
    return <div className="assistant-h5 md:hidden" aria-busy="true" />;
  }

  const showHero = state.messages.length <= 1;

  return (
    <div className="assistant-h5 md:hidden">
      <header className="assistant-h5__top">
        <span className="assistant-h5__top-spacer" aria-hidden />
        <span className="assistant-h5__brand">Voiceila</span>
        <span className="assistant-h5__top-spacer" aria-hidden />
      </header>

      <div className="assistant-h5__msgs" ref={listRef}>
        {showHero ? (
          <div className="assistant-h5__hero">
            <p className="assistant-h5__hero-title">Voiceila 店务助手</p>
            <p className="assistant-h5__hero-sub">说话就能开单、入库、查库存</p>
          </div>
        ) : null}
        {state.messages.map((m) => (
          <div key={m.id} className={`assistant-h5__bubble assistant-h5__bubble--${m.role}`}>
            <p>{m.text}</p>
            {m.choices?.length ? (
              <div className="assistant-h5__choices">
                {m.choices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="assistant-h5__choice"
                    onClick={() => onPickChoice(c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            ) : null}
            {m.action ? (
              <button
                type="button"
                className="assistant-h5__action"
                onClick={() => merchantNavigate(m.action!.href, router)}
              >
                {m.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>

      <div className="assistant-h5__dock">
        <div className="assistant-h5__chips">
          {ASSISTANT_SHORTCUTS.map((s) => (
            <button key={s.id} type="button" className="assistant-h5__chip" onClick={() => onShortcut(s.id)}>
              {s.label}
            </button>
          ))}
        </div>

        {inputMode === "voice" ? (
          <div className="assistant-h5__voice-row">
            <button
              type="button"
              className={`assistant-h5__hold${holding ? " assistant-h5__hold--on" : ""}`}
              disabled={asrBusy}
              onPointerDown={(e) => {
                e.preventDefault();
                (e.currentTarget as HTMLButtonElement).setPointerCapture(e.pointerId);
                void startHold();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                void endHold();
              }}
              onPointerCancel={() => cancelHold()}
              onContextMenu={(e) => e.preventDefault()}
            >
              {asrBusy ? "识别中…" : holding ? "松开结束" : "按住说话"}
            </button>
            <button
              type="button"
              className="assistant-h5__mode-btn"
              aria-label="切换键盘输入"
              onClick={() => {
                cancelHold();
                setInputMode("text");
              }}
            >
              <H5IconKeyboard active size={20} />
            </button>
          </div>
        ) : (
          <div className="assistant-h5__input-row">
            <input
              className="assistant-h5__input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="尽管问，或做个任务…"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  sendText(input);
                }
              }}
            />
            {input.trim() ? (
              <button type="button" className="assistant-h5__send" onClick={() => sendText(input)}>
                发送
              </button>
            ) : (
              <button
                type="button"
                className="assistant-h5__mode-btn"
                aria-label="切换语音输入"
                onClick={() => setInputMode("voice")}
              >
                <H5IconSpeaker active size={20} />
              </button>
            )}
          </div>
        )}
        <p className="assistant-h5__legal">内容由 AI 生成，店务操作请确认后执行</p>
      </div>
    </div>
  );
}
