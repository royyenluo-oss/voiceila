"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { H5VoiceOverlay } from "@/components/h5/H5VoiceOverlay";
import { useVoiceAssistantOptional } from "@/components/merchant/VoiceAssistantContext";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import {
  H5_VOICE_MAX_MS,
  micHelpMessage,
  pcmToBase64,
  useH5VoiceRecorderRef,
} from "@/hooks/useH5VoiceRecorder";
import { createXfyunIatSession, type XfyunIatSession } from "@/hooks/h5-voice/useH5XfyunIatSession";
import { isMobileH5Viewport } from "@/lib/merchant/is-mobile-h5";
import { resolveVoiceIntent } from "@/lib/voice/resolve-voice-intent";
import { formatDataQueryReply, voiceIntentPage, voiceIntentTargetPath } from "@/lib/voice/format-data-reply";
import { hasH5VoicePageHandler, runH5VoicePageHandler } from "@/lib/voice/h5-voice-registry";
import { summarizeVoiceIntent } from "@/lib/voice/summarize-voice-intent";
import { PENDING_VOICE_INTENT_KEY, type VoiceIntent } from "@/lib/voice/types";
import type { AnalyticsSummary } from "@/lib/analytics/store-summary";
import { readCurrentStoreCookie } from "@/lib/store-scope";

export type H5VoicePhase = "idle" | "recording" | "recognizing" | "preview" | "executing";

type AsrClientConfig = {
  configured: boolean;
  realtime: boolean;
};

type H5VoiceContextValue = {
  phase: H5VoicePhase;
  recording: boolean;
  toggleVoice: () => void;
};

const H5VoiceContext = createContext<H5VoiceContextValue | null>(null);

export function useH5VoiceOptional() {
  return useContext(H5VoiceContext);
}

const PREVIEW_MS = 1400;

export function H5VoiceProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const assistant = useVoiceAssistantOptional();
  const { toast } = useVoiceilaToast();
  const getRecorder = useH5VoiceRecorderRef();

  const [phase, setPhase] = useState<H5VoicePhase>("idle");
  const [level, setLevel] = useState(0);
  const [previewText, setPreviewText] = useState("");
  const [asrText, setAsrText] = useState("");
  const [liveText, setLiveText] = useState("");
  const [asrRealtime, setAsrRealtime] = useState(false);
  const asrConfigRef = useRef<AsrClientConfig>({ configured: false, realtime: false });
  const iatSessionRef = useRef<XfyunIatSession | null>(null);
  const maxTimerRef = useRef<number | null>(null);
  const recordingRef = useRef(false);
  const busyRef = useRef(false);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    void fetch("/api/asr/config", { credentials: "include" })
      .then((r) => r.json())
      .then((j: { configured?: boolean; realtime?: boolean }) => {
        asrConfigRef.current = {
          configured: Boolean(j.configured),
          realtime: Boolean(j.realtime),
        };
        setAsrRealtime(Boolean(j.realtime));
      })
      .catch(() => undefined);
  }, []);

  const stopMaxTimer = useCallback(() => {
    if (maxTimerRef.current) {
      window.clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
  }, []);

  const processTranscript = useCallback(
    async (raw: string) => {
      setAsrText(raw);
      const { intent } = await resolveVoiceIntent(raw);
      const summary = summarizeVoiceIntent(intent, raw);
      setPreviewText(summary);
      setPhase("preview");

      await new Promise((r) => window.setTimeout(r, PREVIEW_MS));

      setPhase("executing");
      const feedback = await executeIntent(intent, pathnameRef.current, router, toast);
      if (feedback) toast(feedback, feedback.includes("失败") || feedback.includes("无法") ? "error" : "success");
    },
    [router, toast]
  );

  const finishRecording = useCallback(async () => {
    if (!recordingRef.current) return;
    recordingRef.current = false;
    stopMaxTimer();
    setPhase("recognizing");

    const realtime = asrConfigRef.current.realtime;
    const iat = iatSessionRef.current;

    try {
      let raw = liveText.trim();

      if (realtime && iat) {
        await getRecorder().stop();
        const finalText = (await iat.finish()).trim();
        iatSessionRef.current = null;
        raw = finalText || raw;
      } else {
        iatSessionRef.current?.cancel();
        iatSessionRef.current = null;
        const { pcm } = await getRecorder().stop();
        if (pcm.byteLength < 1600) throw new Error("MIC_EMPTY");

        const res = await fetch("/api/asr/transcribe", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64: pcmToBase64(pcm),
            format: "pcm",
            rate: 16000,
          }),
        });
        const j = (await res.json()) as { ok?: boolean; message?: string; text?: string };
        if (!res.ok || !j.ok || !j.text?.trim()) {
          throw new Error(j.message ?? "ASR_FAILED");
        }
        raw = j.text.trim();
      }

      if (!raw) throw new Error("MIC_EMPTY");
      setPreviewText("");
      await processTranscript(raw);
    } catch (e) {
      iatSessionRef.current?.cancel();
      iatSessionRef.current = null;
      const code = e instanceof Error ? e.message : "ASR_FAILED";
      const name = e instanceof DOMException ? e.name : code;
      toast(micHelpMessage(name === "NotAllowedError" ? "MIC_DENIED" : code), "error");
    } finally {
      busyRef.current = false;
      recordingRef.current = false;
      setLevel(0);
      setPhase("idle");
      setPreviewText("");
      setAsrText("");
      setLiveText("");
    }
  }, [getRecorder, liveText, processTranscript, stopMaxTimer, toast]);

  const startRecording = useCallback(() => {
    if (!isMobileH5Viewport()) return;
    if (busyRef.current || recordingRef.current) return;

    assistant?.stopSpeaking();
    busyRef.current = true;
    recordingRef.current = true;
    setPhase("recording");
    setLevel(0);
    setPreviewText("");
    setAsrText("");
    setLiveText("");

    void (async () => {
      try {
        const realtime = asrConfigRef.current.realtime;
        let iat: XfyunIatSession | null = null;

        if (realtime) {
          const signRes = await fetch("/api/asr/xfyun/sign", { credentials: "include" });
          const sign = (await signRes.json()) as {
            ok?: boolean;
            wsUrl?: string;
            appId?: string;
            business?: Record<string, unknown>;
            error?: string;
          };
          if (!signRes.ok || !sign.ok || !sign.wsUrl || !sign.appId) {
            throw new Error(sign.error ?? "讯飞听写未配置");
          }
          iat = createXfyunIatSession({
            wsUrl: sign.wsUrl,
            appId: sign.appId,
            business: sign.business ?? {},
            onText: (text) => setLiveText(text),
          });
          await iat.connect();
          iatSessionRef.current = iat;
        }

        await getRecorder().start(
          (lv) => setLevel(lv),
          realtime && iat
            ? {
                onPcmChunk: (pcm) => {
                  iat?.feedPcm(pcm);
                },
              }
            : undefined
        );

        stopMaxTimer();
        maxTimerRef.current = window.setTimeout(() => {
          void finishRecording();
        }, H5_VOICE_MAX_MS);
      } catch (e) {
        iatSessionRef.current?.cancel();
        iatSessionRef.current = null;
        busyRef.current = false;
        recordingRef.current = false;
        setPhase("idle");
        getRecorder().cancel();
        const name = e instanceof DOMException ? e.name : e instanceof Error ? e.message : "MIC_DENIED";
        toast(micHelpMessage(name), "error");
      }
    })();
  }, [assistant, finishRecording, getRecorder, stopMaxTimer, toast]);

  const toggleVoice = useCallback(() => {
    if (phase === "recording") {
      void finishRecording();
      return;
    }
    if (phase !== "idle") return;
    startRecording();
  }, [finishRecording, phase, startRecording]);

  useEffect(() => {
    return () => {
      stopMaxTimer();
      iatSessionRef.current?.cancel();
      getRecorder().cancel();
    };
  }, [getRecorder, stopMaxTimer]);

  useEffect(() => {
    const raw = sessionStorage.getItem(PENDING_VOICE_INTENT_KEY);
    if (!raw) return;
    let intent: VoiceIntent;
    try {
      intent = JSON.parse(raw) as VoiceIntent;
    } catch {
      sessionStorage.removeItem(PENDING_VOICE_INTENT_KEY);
      return;
    }
    const page = voiceIntentPage(intent);
    if (!page || !hasH5VoicePageHandler(page)) return;
    sessionStorage.removeItem(PENDING_VOICE_INTENT_KEY);
    void (async () => {
      await new Promise((r) => window.setTimeout(r, 350));
      const msg = await runH5VoicePageHandler(page, intent);
      if (msg) toast(msg, "success");
    })();
  }, [pathname, toast]);

  const value = useMemo(
    (): H5VoiceContextValue => ({
      phase,
      recording: phase === "recording",
      toggleVoice,
    }),
    [phase, toggleVoice]
  );

  return (
    <H5VoiceContext.Provider value={value}>
      {children}
      <H5VoiceOverlay
        phase={phase}
        level={level}
        previewText={previewText}
        asrText={asrText}
        liveText={liveText}
        realtime={asrRealtime}
      />
    </H5VoiceContext.Provider>
  );
}

async function executeIntent(
  intent: VoiceIntent,
  pathname: string,
  router: ReturnType<typeof useRouter>,
  toast: (text: string, kind?: "success" | "error" | "info") => void
): Promise<string> {
  if (intent.kind === "unknown") {
    return `未理解指令：${intent.raw}。可说「帮我下一单套装」「入库3件红色110码」「我要看数据」等。`;
  }

  if (intent.kind === "navigate") {
    const path = voiceIntentTargetPath(intent);
    if (path) router.push(path);
    return intent.tab === "sales" ? "已打开开单" : intent.tab === "inbound" ? "已打开入库" : "已打开数据";
  }

  const page = voiceIntentPage(intent);
  if (!page) return "无法执行该指令";

  const target = voiceIntentTargetPath(intent);
  if (target && !pathname.startsWith(target)) {
    sessionStorage.setItem(PENDING_VOICE_INTENT_KEY, JSON.stringify(intent));
    router.push(target);
    return "正在跳转并执行…";
  }

  if (intent.kind === "data_query" && !hasH5VoicePageHandler("analytics")) {
    const storeId = readCurrentStoreCookie();
    if (!storeId) return "请先选择门店";
    const res = await fetch(`/api/analytics/summary?storeId=${encodeURIComponent(storeId)}&range=30`, {
      credentials: "include",
    });
    const j = (await res.json()) as { ok?: boolean; summary?: AnalyticsSummary; message?: string };
    if (!res.ok || !j.ok || !j.summary) return j.message ?? "获取数据失败";
    return formatDataQueryReply(intent, j.summary);
  }

  const msg = await runH5VoicePageHandler(page, intent);
  if (msg) return msg;

  sessionStorage.setItem(PENDING_VOICE_INTENT_KEY, JSON.stringify(intent));
  if (target) router.push(target);
  return "正在跳转并执行…";
}
