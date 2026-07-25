"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie } from "@/lib/store-session";
import {
  collectLearnValues,
  emptyDictFieldsFromConfig,
  sortDictItems,
  syncLineLegacyFromDict,
  type InboundFieldDictItem,
} from "@/lib/inbound-field-dict";
import { AI_CODE_FILL_ANNOUNCEMENT, applyAiCodeFillToLines, readAiCodeFillEnabled, writeAiCodeFillEnabled } from "@/lib/inbound-ai-code-fill";
import {
  enrichAllLinesInOrder,
  enrichIncomingLines,
  INBOUND_SAME_NAME_MERGE_HINT,
} from "@/lib/inbound-recognition-enrich";
import {
  codeDonorsFromDraftLines,
  loadInboundCodeDonorsForStore,
  mergeCodeDonorMaps,
  type InboundCodeDonor,
} from "@/lib/inbound-code-donors";
import {
  formatInboundSubmitUserMessage,
  formatInboundSystemErrorMessage,
  inboundFieldDomId,
  scrollToInboundFieldError,
  validateInboundSubmit,
  type InboundFieldError,
} from "@/lib/inbound-submit-validation";
import { learnInboundFieldPools, loadInboundFieldDict } from "@/lib/inbound-dict-db";
import { mergeDraftLines } from "@/lib/inbound-merge";
import { persistInboundLines } from "@/lib/inbound-persist";
import { STOCK_SIZES, LETTER_SIZES, newInboundLine, type InboundLineDraft, type SizeKey, type LetterSizeKey, type InboundSizeMode } from "@/lib/inbound-types";
import { lineHasInboundQty, switchLineSizeMode, totalInboundQty, detectSizeModeFromText, normalizeLetterSize } from "@/lib/inbound-size-grid";
import { normalizeSizeToken } from "@/lib/inbound-merge";
import {
  buildInboundLinePatchFromOcrTag,
  matchProductTypeId,
} from "@/lib/ocr-tag/apply-ocr-tag-to-line";
import type { OcrTagPipelineDebug } from "@/lib/ocr-tag/pipeline-debug";
import type { OcrTagJson } from "@/lib/ocr-tag/tag-json";
import { sanitizeColorField } from "@/lib/ocr-tag/color-sanitize";
import { normalizeImageFileForUpload, pickImageDisplayUrl } from "@/lib/product-images/client-normalize";
import { InboundPageH5 } from "@/components/inbound/h5/InboundPageH5";
import { useRegisterH5InboundVoice } from "@/hooks/h5-voice/useRegisterH5InboundVoice";
import type { VoiceIntent } from "@/lib/voice/types";
import "@/components/inbound/h5/inbound-page-h5.css";
import { MerchantPageHeader } from "@/components/merchant/MerchantPageHeader";
import { watchMobileH5Viewport } from "@/lib/merchant/is-mobile-h5";
import { ComboboxField } from "./ComboboxField";
import { useOcrTagLog } from "./OcrTagLogContext";
import { buildInboundLinesFromPurchaseItems } from "@/lib/inbound-purchase-list";
import type { PurchaseListItem } from "@/lib/inbound-purchase-list/types";
import { useUiHint } from "@/lib/merchant/use-ui-hint";
import { useVoiceAssistantOptional } from "@/components/merchant/VoiceAssistantContext";

type ProductType = { id: string; name: string };
type Platform = "pc" | "mobile" | "miniprogram";

const OCR_MAX_EDGE = 1024;
const OCR_JPEG_QUALITY = 0.85;
const OCR_FETCH_TIMEOUT_MS = 300_000;

/** 下方有专用控件，不在字典网格重复展示 */
const INBOUND_DICT_SKIP_KEYS = new Set(["size", "cost_price", "sale_price", "member_sale_price"]);

function detectPlatform(): Platform {
  if (typeof window === "undefined") return "pc";
  const w = window as { __wxjs_environment?: string };
  if (w.__wxjs_environment === "miniprogram") return "miniprogram";
  if (window.matchMedia("(max-width: 767px)").matches) return "mobile";
  return "pc";
}

async function prepareTagImageForOcr(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const longEdge = Math.max(bitmap.width, bitmap.height);
  const scale = longEdge > OCR_MAX_EDGE ? OCR_MAX_EDGE / longEdge : 1;
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("浏览器不支持 Canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  let quality = OCR_JPEG_QUALITY;
  for (let i = 0; i < 8; i++) {
    const blob: Blob | null = await new Promise((r) => canvas.toBlob((b) => r(b), "image/jpeg", quality));
    if (blob && blob.size <= 900_000) return blob;
    quality -= 0.05;
  }
  const last: Blob | null = await new Promise((r) => canvas.toBlob((b) => r(b), "image/jpeg", 0.75));
  if (!last) throw new Error("图片处理失败");
  return last;
}

function lineHasContent(line: InboundLineDraft): boolean {
  if (line.productCode.trim() || line.productName.trim() || line.style.trim()) return true;
  if (Object.values(line.dictFields).some((v) => String(v).trim())) return true;
  return lineHasInboundQty(line);
}

function totalQty(line: InboundLineDraft) {
  return totalInboundQty(line);
}

export function InboundAiPage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { pushLog, openPanel } = useOcrTagLog();
  const { hintClick } = useUiHint();
  const assistant = useVoiceAssistantOptional();
  const [storeId] = useState<string | null>(() => getCurrentStoreCookie());
  const [storeName, setStoreName] = useState("");
  const [dictConfig, setDictConfig] = useState<InboundFieldDictItem[]>([]);
  const [productTypes, setProductTypes] = useState<ProductType[]>([]);
  const [lines, setLines] = useState<InboundLineDraft[]>([]);
  const [recognizing, setRecognizing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<InboundFieldError[]>([]);
  const [aiCodeFillEnabled, setAiCodeFillEnabled] = useState(true);
  const [platform, setPlatform] = useState<Platform>("pc");
  const [isMobileH5, setIsMobileH5] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const recognitionEnrichStatsRef = useRef({ sameNameFilledCount: 0 });
  const storeCodeDonorsRef = useRef<Map<string, InboundCodeDonor>>(new Map());

  const hasData = lines.some(lineHasContent);
  const sortedDict = useMemo(() => sortDictItems(dictConfig), [dictConfig]);
  const defaultTypeId = productTypes[0]?.id ?? "";

  const recordLog = useCallback(
    (log: OcrTagPipelineDebug | undefined, error?: string) => {
      if (log) pushLog({ ...log, id: crypto.randomUUID(), error });
      else if (error)
        pushLog({
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          step: "upload-ocr-tag",
          model: "—",
          paddle: { fullText: "", lines: [] },
          qwen: { system: "", user: "" },
          final: { sku: "", name: "", color: "", size: "", price: "", category: "", barcode: "" },
          error,
        });
    },
    [pushLog]
  );

  useEffect(() => {
    setPlatform(detectPlatform());
    const apply = (mobile: boolean) => {
      setIsMobileH5(mobile);
      setAiCodeFillEnabled(mobile ? true : readAiCodeFillEnabled());
    };
    return watchMobileH5Viewport(apply);
  }, []);

  const refreshStoreCodeDonors = useCallback(async () => {
    if (!storeId) return;
    storeCodeDonorsRef.current = await loadInboundCodeDonorsForStore(supabase, storeId);
  }, [storeId, supabase]);

  const donorsForEnrich = useCallback((prev: InboundLineDraft[]) => {
    return mergeCodeDonorMaps(storeCodeDonorsRef.current, codeDonorsFromDraftLines(prev));
  }, []);

  useEffect(() => {
    void refreshStoreCodeDonors();
  }, [refreshStoreCodeDonors]);

  const fieldErrorFor = useCallback(
    (rowId: string, fieldKey: string) =>
      fieldErrors.find((e) => e.rowId === rowId && e.fieldKey === fieldKey)?.message ?? null,
    [fieldErrors]
  );

  const announceInboundTip = useCallback(
    (text: string, kind: "error" | "success" = "error") => {
      if (kind === "success") {
        void assistant?.speakInboundSuccess();
        return;
      }
      const tip = text.trim();
      if (!tip) return;
      void assistant?.speakAction(tip, "actionError");
    },
    [assistant]
  );

  const applyAiCodeFillIfEnabled = useCallback(
    (prev: InboundLineDraft[]): InboundLineDraft[] => {
      if (!aiCodeFillEnabled) return prev;
      const { lines: filled, filledRowCount } = applyAiCodeFillToLines(prev);
      if (filledRowCount > 0) {
        queueMicrotask(() => {
          void assistant?.speakIntro(AI_CODE_FILL_ANNOUNCEMENT, "uiHint", "intro:aiCodeFill");
        });
      }
      return filled;
    },
    [aiCodeFillEnabled, assistant]
  );

  useEffect(() => {
    if (!storeId) {
      setMessage("请先在顶部选择门店");
      return;
    }
    void (async () => {
      const [{ data: store }, types, dict] = await Promise.all([
        supabase.from("stores").select("name").eq("id", storeId).maybeSingle(),
        supabase.from("product_types").select("id,name").eq("store_id", storeId).order("created_at"),
        loadInboundFieldDict(supabase, storeId),
      ]);
      setStoreName((store as { name?: string } | null)?.name ?? "");
      setProductTypes((types.data ?? []) as ProductType[]);
      setDictConfig(dict);
    })();
  }, [storeId, supabase]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mode = new URLSearchParams(window.location.search).get("mode");
    if (mode === "camera") {
      window.setTimeout(() => cameraInputRef.current?.click(), 400);
    } else if (mode === "excel") {
      window.setTimeout(() => excelInputRef.current?.click(), 400);
    }
  }, []);

  const resetUpload = useCallback(() => {
    setLines([]);
    setMessage("");
  }, []);

  const handleCancel = useCallback(() => {
    if (!hasData) {
      resetUpload();
      return;
    }
    if (window.confirm("是否放弃本次入库数据？")) resetUpload();
  }, [hasData, resetUpload]);

  const applyOcrJson = useCallback(
    (json: OcrTagJson) => {
      const patch = buildInboundLinePatchFromOcrTag(json, productTypes, defaultTypeId, sortedDict);
      const base = emptyDictFieldsFromConfig(sortedDict);
      const line = newInboundLine(patch.productTypeId ?? defaultTypeId, undefined, {
        ...base,
        ...patch.dictFields,
      });
      Object.assign(line, patch);
      syncLineLegacyFromDict(line);
      setLines((prev) => {
        const donors = donorsForEnrich(prev);
        const { lines: enriched, sameNameFilledCount } = enrichIncomingLines(prev, [line], donors);
        recognitionEnrichStatsRef.current.sameNameFilledCount += sameNameFilledCount;
        return mergeDraftLines([...prev, ...enriched]);
      });
    },
    [defaultTypeId, productTypes, sortedDict, donorsForEnrich]
  );

  const applyPurchaseItems = useCallback(
    (items: PurchaseListItem[]) => {
      const built = buildInboundLinesFromPurchaseItems(items, productTypes, defaultTypeId, sortedDict);
      setLines((prev) => {
        const donors = donorsForEnrich(prev);
        const { lines: enriched, sameNameFilledCount } = enrichIncomingLines(prev, built, donors);
        recognitionEnrichStatsRef.current.sameNameFilledCount += sameNameFilledCount;
        for (const row of enriched) syncLineLegacyFromDict(row);
        return mergeDraftLines([...prev, ...enriched]);
      });
    },
    [defaultTypeId, productTypes, sortedDict, donorsForEnrich]
  );

  const runOcrOnFile = useCallback(
    async (file: File) => {
      const blob = await prepareTagImageForOcr(file);
      const body = new FormData();
      body.append("file", blob, "inbound-tag.jpg");
      if (storeId) body.append("storeId", storeId);
      body.append("source", "inbound");
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), OCR_FETCH_TIMEOUT_MS);
      const res = await fetch("/api/ocr-tag", { method: "POST", body, signal: controller.signal });
      window.clearTimeout(timer);
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        docType?: "tag" | "purchase_list";
        data?: OcrTagJson;
        purchaseItems?: PurchaseListItem[];
        log?: OcrTagPipelineDebug;
        error?: string;
      } | null;
      if (!res.ok || !payload?.ok) {
        if (res.status === 402 || (payload as { code?: string } | null)?.code === "QUOTA_EXCEEDED") {
          window.dispatchEvent(
            new CustomEvent("voiceila:quota-exceeded", {
              detail: { message: payload?.error ?? "本月额度已用完" },
            })
          );
        }
        recordLog(payload?.log, payload?.error ?? `识别失败 HTTP ${res.status}`);
        throw new Error(payload?.error ?? `识别失败 HTTP ${res.status}`);
      }
      recordLog(payload.log);
      if (payload.docType === "purchase_list" && payload.purchaseItems?.length) {
        applyPurchaseItems(payload.purchaseItems);
        return;
      }
      if (!payload.data) {
        throw new Error("识别结果为空");
      }
      applyOcrJson(payload.data);
    },
    [applyOcrJson, applyPurchaseItems, recordLog, storeId]
  );

  const processFiles = useCallback(
    async (images: File[], excel: File | null) => {
      if (!storeId) {
        setMessage("请先选择门店");
        return;
      }
      setRecognizing(true);
      setMessage("识别中，请稍候…");
      recognitionEnrichStatsRef.current.sameNameFilledCount = 0;
      try {
        await refreshStoreCodeDonors();
        for (const img of images) {
          await runOcrOnFile(img);
        }
        if (images.length > 0) {
          setLines((prev) => {
            const donors = donorsForEnrich(prev);
            const enriched = enrichAllLinesInOrder(prev, donors);
            recognitionEnrichStatsRef.current.sameNameFilledCount += enriched.sameNameFilledCount;
            const codeFilled = applyAiCodeFillIfEnabled(enriched.lines);
            const showSameNameHint = recognitionEnrichStatsRef.current.sameNameFilledCount > 0;
            const completeBase = "识别完成，请核对后入库";
            queueMicrotask(() => {
              if (showSameNameHint) {
                setMessage(`${completeBase}。${INBOUND_SAME_NAME_MERGE_HINT}`);
                void assistant?.speakAction(INBOUND_SAME_NAME_MERGE_HINT, "actionSuccess");
              } else {
                setMessage(completeBase);
              }
            });
            return codeFilled;
          });
        } else if (excel) {
          const buf = await excel.arrayBuffer();
          const { parseInboundExcel } = await import("@/lib/inbound-excel");
          const parsed = parseInboundExcel(buf, defaultTypeId);
          const withDict = parsed.lines.map((line) => {
            const df = emptyDictFieldsFromConfig(sortedDict);
            df.sku = line.productCode;
            df.name = line.productName;
            df.style = line.style;
            df.color = line.color;
            const cat = productTypes.find((t) => t.id === line.productTypeId)?.name ?? "";
            df.category = cat;
            line.dictFields = df;
            syncLineLegacyFromDict(line);
            return line;
          });
          setLines((prev) => mergeDraftLines([...prev, ...withDict]));
          if (parsed.warnings.length) setMessage(parsed.warnings.join("；"));
          else setMessage("识别完成，请核对后入库");
        }
      } catch (e) {
        const msg =
          e instanceof DOMException && e.name === "AbortError"
            ? "识别超时，请确认 ocr:serve 已启动"
            : e instanceof Error
              ? e.message
              : "识别失败";
        setMessage(msg);
      } finally {
        setRecognizing(false);
      }
    },
    [defaultTypeId, runOcrOnFile, sortedDict, storeId, productTypes, applyAiCodeFillIfEnabled, assistant, donorsForEnrich, refreshStoreCodeDonors]
  );

  const onPickImages = useCallback(
    async (files: FileList | File[]) => {
      const list = [...files].filter((f) => f.type.startsWith("image/"));
      const excel = [...files].find((f) => /\.xlsx?$/i.test(f.name) || f.type.includes("sheet"));
      if (list.length === 0 && !excel) {
        setMessage("请选择图片或 Excel");
        return;
      }
      await processFiles(list, excel ?? null);
    },
    [processFiles]
  );

  async function resolveProductTypeId(category: string): Promise<string> {
    const name = category.trim() || "套装";
    const hit = productTypes.find((t) => t.name === name);
    if (hit) return hit.id;
    const { data, error } = await supabase
      .from("product_types")
      .insert({ store_id: storeId, name })
      .select("id")
      .single();
    if (error || !data) return matchProductTypeId(productTypes, name, defaultTypeId);
    const id = (data as { id: string }).id;
    setProductTypes((prev) => [...prev, { id, name }]);
    return id;
  }

  async function uploadPendingImages(storeId: string, draftLines: InboundLineDraft[]) {
    for (const line of draftLines) {
      const code = line.productCode.trim();
      if (!code) continue;
      for (const img of line.pendingImages) {
        if (!img.file || img.savedPath) continue;
        const blob = await normalizeImageFileForUpload(img.file);
        const body = new FormData();
        body.append("storeId", storeId);
        body.append("productCode", code);
        body.append("barcode", line.barcode);
        body.append("file", blob, "product.jpg");
        const res = await fetch("/api/product-images", { method: "POST", body, credentials: "include" });
        const j = (await res.json()) as { ok?: boolean; error?: string; image?: { image_path: string; image_url?: string } };
        if (!res.ok || !j.ok) {
          throw new Error(j.error || "商品图片上传失败");
        }
      }
    }
  }

  async function submitInbound(mode: "continue" | "home") {
    if (!storeId) {
      const tip = "请先在顶部选择门店，再完成入库。";
      setMessage(tip);
      announceInboundTip(tip);
      return;
    }
    const prepared = await Promise.all(
      lines.map(async (line) => {
        syncLineLegacyFromDict(line);
        const cat = line.dictFields.category ?? "";
        const typeId = await resolveProductTypeId(cat);
        return { ...line, productTypeId: typeId };
      })
    );

    const errors = validateInboundSubmit(prepared, sortedDict);
    if (errors.length > 0) {
      setFieldErrors(errors);
      const tip = formatInboundSubmitUserMessage(errors, sortedDict, prepared);
      setMessage(tip);
      announceInboundTip(tip);
      requestAnimationFrame(() => scrollToInboundFieldError(errors));
      return;
    }
    setFieldErrors([]);

    setLoading(true);
    try {
      await uploadPendingImages(storeId, prepared);
      await persistInboundLines(supabase, storeId, prepared);
      const learn = collectLearnValues(sortedDict, prepared);
      await learnInboundFieldPools(supabase, storeId, dictConfig, learn);
      const refreshed = await loadInboundFieldDict(supabase, storeId);
      setDictConfig(refreshed);
      if (mode === "continue") {
        setMessage("入库成功，可继续添加下一批");
        resetUpload();
      } else {
        setMessage("入库成功");
        resetUpload();
      }
      announceInboundTip("ok", "success");
      void refreshStoreCodeDonors();
    } catch (e) {
      const tip = formatInboundSystemErrorMessage(e instanceof Error ? e.message : "入库失败");
      setMessage(tip);
      announceInboundTip(tip);
    } finally {
      setLoading(false);
    }
  }

  function updateLine(rowId: string, patch: Partial<InboundLineDraft>) {
    setFieldErrors((prev) => prev.filter((e) => e.rowId !== rowId));
    setLines((prev) =>
      prev.map((line) => {
        if (line.rowId !== rowId) return line;
        const next = { ...line, ...patch };
        if (patch.dictFields) {
          next.dictFields = { ...line.dictFields, ...patch.dictFields };
          if (patch.dictFields.color !== undefined) {
            next.dictFields.color = sanitizeColorField(String(patch.dictFields.color));
          }
          syncLineLegacyFromDict(next);
          syncLineLegacyFromDict(next);
        }
        if (patch.color !== undefined) next.color = sanitizeColorField(patch.color);
        return next;
      })
    );
  }

  async function addLineImages(rowId: string, files: FileList | File[]) {
    const list = [...files].filter((f) => f.type.startsWith("image/"));
    const normalized: { file: File; previewUrl: string }[] = [];
    for (const file of list) {
      try {
        const blob = await normalizeImageFileForUpload(file);
        const previewUrl = URL.createObjectURL(blob);
        const uploadFile = blob instanceof File ? blob : new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
        normalized.push({ file: uploadFile, previewUrl });
      } catch (e) {
        setMessage(e instanceof Error ? e.message : "图片无法读取");
      }
    }
    if (normalized.length === 0) return;
    setLines((prev) =>
      prev.map((line) => {
        if (line.rowId !== rowId) return line;
        const remain = 9 - line.pendingImages.length;
        const slice = normalized.slice(0, remain);
        return { ...line, pendingImages: [...line.pendingImages, ...slice] };
      })
    );
  }

  function removeLineImage(rowId: string, index: number) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.rowId !== rowId) return line;
        const next = [...line.pendingImages];
        const removed = next.splice(index, 1)[0];
        if (removed?.previewUrl.startsWith("blob:")) URL.revokeObjectURL(removed.previewUrl);
        return { ...line, pendingImages: next };
      })
    );
  }

  function updateSizeQty(rowId: string, size: SizeKey, value: number) {
    setFieldErrors((prev) => prev.filter((e) => e.rowId !== rowId));
    setLines((prev) =>
      prev.map((line) => {
        if (line.rowId !== rowId) return line;
        const n = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
        return { ...line, sizeQty: { ...line.sizeQty, [size]: n } };
      })
    );
  }

  function updateLetterSizeQty(rowId: string, size: LetterSizeKey, value: number) {
    setFieldErrors((prev) => prev.filter((e) => e.rowId !== rowId));
    setLines((prev) =>
      prev.map((line) => {
        if (line.rowId !== rowId) return line;
        const n = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
        return { ...line, letterSizeQty: { ...line.letterSizeQty, [size]: n } };
      })
    );
  }

  function toggleLineSizeMode(rowId: string, mode: InboundSizeMode) {
    setLines((prev) =>
      prev.map((line) => (line.rowId === rowId ? switchLineSizeMode(line, mode) : line))
    );
  }

  function addManualLine() {
    const df = emptyDictFieldsFromConfig(sortedDict);
    const cat = df.category ?? "套装";
    const typeId = matchProductTypeId(productTypes, cat, defaultTypeId);
    setLines((prev) => [...prev, newInboundLine(typeId, undefined, df)]);
  }

  const handleVoiceInbound = useCallback(
    (intent: Extract<VoiceIntent, { kind: "inbound_add" }>) => {
      const df = emptyDictFieldsFromConfig(sortedDict);
      const cat = df.category ?? "套装";
      const typeId = matchProductTypeId(productTypes, cat, defaultTypeId);
      const name = intent.name.trim();
      const color = intent.color?.trim() ?? "";
      const sizeRaw = intent.size?.trim() || "";
      const qty = intent.qty;

      setLines((prev) => {
        let line = newInboundLine(typeId, undefined, {
          ...df,
          name,
          style: intent.style ?? name,
          ...(color ? { color: sanitizeColorField(color) } : {}),
        });
        syncLineLegacyFromDict(line);
        if (sizeRaw) {
          const mode = detectSizeModeFromText(sizeRaw);
          line = switchLineSizeMode(line, mode);
          if (mode === "numeric") {
            const num =
              normalizeSizeToken(sizeRaw) ??
              (STOCK_SIZES.includes(sizeRaw as SizeKey) ? (sizeRaw as SizeKey) : "100");
            line.sizeQty = { ...line.sizeQty, [num]: qty };
          } else {
            const letter = normalizeLetterSize(sizeRaw) ?? "均码";
            line.letterSizeQty = { ...line.letterSizeQty, [letter]: qty };
          }
        } else if (qty > 1) {
          line.letterSizeQty = { ...line.letterSizeQty, 均码: qty };
        }
        return applyAiCodeFillIfEnabled([...prev, line]);
      });

      const colorTip = color || "颜色待填";
      const sizeTip = sizeRaw || "尺码待选";
      return `已添加入库行：${name}，${colorTip}，${sizeTip}，${qty} 件，请核对后保存`;
    },
    [applyAiCodeFillIfEnabled, defaultTypeId, productTypes, sortedDict]
  );

  useRegisterH5InboundVoice({ onVoiceInbound: handleVoiceInbound });

  const uploadButtons = (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        disabled={recognizing}
        onClick={hintClick("inbound.photo", () => imageInputRef.current?.click())}
        className="merchant-btn-primary rounded-lg px-4 py-2 text-sm disabled:opacity-50"
      >
        {recognizing ? "识别中…" : "上传图片"}
      </button>
      <button
        type="button"
        disabled={recognizing}
        onClick={hintClick("inbound.excel", () => excelInputRef.current?.click())}
        className="rounded-lg border border-indigo-300 bg-white px-4 py-2 text-sm text-indigo-800 disabled:opacity-50"
      >
        导入 Excel 入库单
      </button>
    </div>
  );

  return (
    <div
      className={`merchant-page ${isMobileH5 ? "merchant-page--h5" : ""} ${isMobileH5 && hasData ? "pb-28" : ""}`}
    >
      {!isMobileH5 ? (
        <MerchantPageHeader
          title="商品入库"
          subtitle="拍照识别吊牌或采购清单，AI 自动填充入库信息"
          actions={
            <div className="hidden flex-wrap items-center justify-end gap-3 md:flex">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-gray-300 accent-[#6366f1]"
                  checked={aiCodeFillEnabled}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setAiCodeFillEnabled(on);
                    writeAiCodeFillEnabled(on);
                  }}
                />
                <span>AI补全条码/商品编号</span>
              </label>
              <button type="button" onClick={openPanel} className="merchant-btn-outline">
                查看识别日志
              </button>
            </div>
          }
        />
      ) : null}

      {isMobileH5 && !hasData ? (
        <InboundPageH5
          recognizing={recognizing}
          onCamera={() => cameraInputRef.current?.click()}
          onAlbum={() => imageInputRef.current?.click()}
          onExcel={() => excelInputRef.current?.click()}
        />
      ) : null}

      {!isMobileH5 ? (
      <section
        className={`mx-3 rounded-xl border p-4 transition md:mx-0 ${
          dragOver ? "border-indigo-400 bg-[#eef2ff]/60" : "border-indigo-100 bg-[#eef2ff]"
        }`}
        onDragOver={(e) => {
          if (platform !== "pc") return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (platform !== "pc") return;
          e.preventDefault();
          setDragOver(false);
          const files = e.dataTransfer.files;
          if (files?.length) void onPickImages(files);
        }}
      >
        {recognizing ? (
          <p className="mb-3 text-sm font-medium text-[#6366f1]">正在识别，请勿关闭页面…</p>
        ) : null}
        {!hasData && !recognizing ? (
          <p className="mb-3 text-center text-sm text-gray-500">
            拖拽吊牌、采购清单等图片到此处，或点击下方按钮
          </p>
        ) : null}
        <div className={!hasData ? "flex flex-wrap justify-center gap-2 py-6" : ""}>{uploadButtons}</div>
      </section>
      ) : null}

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple={!isMobileH5 && platform === "pc"}
        className="hidden"
        onChange={(e) => void onPickImages(e.target.files ?? [])}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => void onPickImages(e.target.files ?? [])}
      />
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void processFiles([], f);
        }}
      />

      {hasData ? (
        <section className="mx-3 space-y-4 md:mx-0">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold text-gray-800">识别结果</h3>
            <button
              type="button"
              onClick={addManualLine}
              className="rounded-lg border border-indigo-300 px-3 py-1.5 text-sm text-indigo-800"
            >
              + 添加一行
            </button>
          </div>
          {lines.map((line, idx) => (
            <div key={line.rowId} className="rounded-xl border border-gray-200 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-medium text-gray-700">商品 {idx + 1}</span>
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((l) => l.rowId !== line.rowId))}
                  className="text-sm text-red-600"
                >
                  删除
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {sortedDict.map((cfg) => {
                  if (cfg.data_type === "image" || cfg.field_key === "image") return null;
                  if (INBOUND_DICT_SKIP_KEYS.has(cfg.field_key)) return null;
                  const val = String(line.dictFields[cfg.field_key] ?? "");
                  const onDict = (v: string) => {
                    const patch: Partial<InboundLineDraft> = {
                      dictFields: { ...line.dictFields, [cfg.field_key]: v },
                    };
                    if (cfg.field_key === "barcode") patch.barcode = v.trim();
                    if (cfg.field_key === "cost_price") patch.costPrice = Number(v.replace(/,/g, "")) || 0;
                    if (cfg.field_key === "sale_price") patch.salePrice = Number(v.replace(/,/g, "")) || 0;
                    if (cfg.field_key === "member_sale_price") {
                      patch.memberSalePrice = Number(v.replace(/,/g, "")) || 0;
                    }
                    updateLine(line.rowId, patch);
                  };
                  if (cfg.control_type === "input" || cfg.field_key === "barcode") {
                    const fieldKey = cfg.field_key;
                    const err = fieldErrorFor(line.rowId, fieldKey);
                    return (
                      <label key={cfg.field_key} className="block text-xs text-gray-600">
                        {cfg.field_label}
                        <input
                          id={inboundFieldDomId(line.rowId, fieldKey)}
                          value={cfg.field_key === "barcode" ? line.barcode || val : val}
                          onChange={(e) => onDict(e.target.value)}
                          inputMode={cfg.data_type === "number" ? "decimal" : "text"}
                          className={`mt-1 w-full rounded-lg border px-2 py-1.5 text-sm font-mono ${
                            err ? "border-red-400" : "border-gray-300"
                          }`}
                        />
                        {err ? <span className="mt-0.5 block text-[11px] text-red-600">{err}</span> : null}
                      </label>
                    );
                  }
                  return (
                    <ComboboxField
                      key={cfg.field_key}
                      id={inboundFieldDomId(line.rowId, cfg.field_key)}
                      label={cfg.field_label}
                      value={val}
                      optionPool={cfg.option_pool}
                      dataType={cfg.data_type === "number" ? "number" : "text"}
                      onChange={onDict}
                      error={fieldErrorFor(line.rowId, cfg.field_key)}
                    />
                  );
                })}
              </div>
              <div className="mt-3">
                <p className="text-xs font-medium text-gray-600">商品图片（最多 9 张，可选）</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {line.pendingImages.map((img, imgIdx) => (
                    <div key={imgIdx} className="relative h-16 w-16 overflow-hidden rounded border">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={pickImageDisplayUrl(img)} alt="" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removeLineImage(line.rowId, imgIdx)}
                        className="absolute right-0 top-0 bg-black/50 px-1 text-xs text-white"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {line.pendingImages.length < 9 ? (
                    <label className="flex h-16 w-16 cursor-pointer items-center justify-center rounded border border-dashed border-gray-300 text-xs text-gray-500">
                      +
                      <input
                        type="file"
                        accept="image/*"
                        capture={platform !== "pc" ? "environment" : undefined}
                        multiple={platform === "pc"}
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files?.length) void addLineImages(line.rowId, e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  ) : null}
                </div>
              </div>
              <div className="mt-3" id={inboundFieldDomId(line.rowId, "size_qty")}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-gray-700">尺码</span>
                  <div className="inline-flex overflow-hidden rounded-lg border border-indigo-200 text-xs">
                    <button
                      type="button"
                      onClick={() => toggleLineSizeMode(line.rowId, "numeric")}
                      className={`px-2.5 py-1 ${line.sizeMode !== "letter" ? "bg-[#6366f1] text-white" : "bg-white text-gray-600"}`}
                    >
                      数字
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleLineSizeMode(line.rowId, "letter")}
                      className={`px-2.5 py-1 ${line.sizeMode === "letter" ? "bg-[#6366f1] text-white" : "bg-white text-gray-600"}`}
                    >
                      字母
                    </button>
                  </div>
                </div>
                {line.sizeMode === "letter" ? (
                  <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                    {LETTER_SIZES.map((sz) => (
                      <label key={sz} className="text-xs text-gray-600">
                        {sz}
                        <input
                          type="number"
                          min={0}
                          value={line.letterSizeQty?.[sz] ?? 0}
                          onChange={(e) => updateLetterSizeQty(line.rowId, sz, Number(e.target.value))}
                          className={`mt-0.5 w-full rounded border px-2 py-1 text-sm ${
                            fieldErrorFor(line.rowId, "size_qty") ? "border-red-400" : "border-gray-300"
                          }`}
                        />
                      </label>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {STOCK_SIZES.map((sz) => (
                      <label key={sz} className="text-xs text-gray-600">
                        {sz}
                        <input
                          type="number"
                          min={0}
                          value={line.sizeQty[sz] ?? 0}
                          onChange={(e) => updateSizeQty(line.rowId, sz, Number(e.target.value))}
                          className={`mt-0.5 w-full rounded border px-2 py-1 text-sm ${
                            fieldErrorFor(line.rowId, "size_qty") ? "border-red-400" : "border-gray-300"
                          }`}
                        />
                      </label>
                    ))}
                  </div>
                )}
                {fieldErrorFor(line.rowId, "size_qty") ? (
                  <p className="mt-1 text-[11px] text-red-600">{fieldErrorFor(line.rowId, "size_qty")}</p>
                ) : null}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="text-xs text-gray-600">
                  成本价
                  <input
                    id={inboundFieldDomId(line.rowId, "cost_price")}
                    type="number"
                    min={0}
                    step="0.01"
                    value={line.costPrice || ""}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      updateLine(line.rowId, {
                        costPrice: n,
                        dictFields: { ...line.dictFields, cost_price: e.target.value },
                      });
                    }}
                    className={`mt-0.5 w-full rounded border px-2 py-1 text-sm ${
                      fieldErrorFor(line.rowId, "cost_price") ? "border-red-400" : "border-gray-300"
                    }`}
                  />
                  {fieldErrorFor(line.rowId, "cost_price") ? (
                    <span className="mt-0.5 block text-[11px] text-red-600">
                      {fieldErrorFor(line.rowId, "cost_price")}
                    </span>
                  ) : null}
                </label>
                <label className="text-xs text-gray-600">
                  售价
                  <input
                    id={inboundFieldDomId(line.rowId, "sale_price")}
                    type="number"
                    min={0}
                    step="0.01"
                    value={line.salePrice || ""}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      updateLine(line.rowId, {
                        salePrice: n,
                        dictFields: { ...line.dictFields, sale_price: e.target.value },
                      });
                    }}
                    className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1 text-sm"
                  />
                </label>
                <label className="text-xs text-gray-600">
                  会员价
                  <input
                    id={inboundFieldDomId(line.rowId, "member_sale_price")}
                    type="number"
                    min={0}
                    step="0.01"
                    value={line.memberSalePrice || ""}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      updateLine(line.rowId, {
                        memberSalePrice: n,
                        dictFields: { ...line.dictFields, member_sale_price: e.target.value },
                      });
                    }}
                    className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1 text-sm"
                  />
                </label>
              </div>
              <p className="mt-2 text-xs text-gray-500">本行合计 {totalQty(line)} 件</p>
            </div>
          ))}
        </section>
      ) : null}

      {message && isMobileH5 && !hasData ? (
        <p
          className={`mx-4 mb-3 rounded-lg px-3 py-2 text-sm ${
            message.includes("成功")
              ? "bg-emerald-50 text-emerald-900"
              : "bg-amber-50 text-amber-900"
          }`}
        >
          {message}
        </p>
      ) : null}

      {message && (!isMobileH5 || hasData) ? (
        <p
          className={`mx-3 rounded-lg px-3 py-2 text-sm md:mx-0 ${
            message.includes("成功")
              ? "bg-emerald-50 text-emerald-900"
              : fieldErrors.length > 0
                ? "bg-red-50 text-red-800"
                : "bg-amber-50 text-amber-900"
          }`}
        >
          {message}
        </p>
      ) : null}

      {hasData ? (
        <footer className="merchant-fixed-above-nav fixed left-0 right-0 z-[35] border-t border-gray-200 bg-white/95 px-4 py-3 md:static md:border-0 md:bg-transparent md:p-0">
          <div className="mx-auto flex max-w-3xl gap-2">
            <button type="button" onClick={handleCancel} className="flex-1 rounded-xl border border-gray-300 py-2.5 text-sm">
              取消
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void submitInbound("continue")}
              className="flex-1 rounded-xl border border-indigo-300 bg-[#eef2ff] py-2.5 text-sm font-medium text-indigo-800 disabled:opacity-50"
            >
              {loading ? "处理中…" : "入库并继续添加"}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={hintClick("inbound.submit", () => void submitInbound("home"))}
              className="flex-1 rounded-xl h5-btn-primary py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              完成入库
            </button>
          </div>
        </footer>
      ) : null}
    </div>
  );
}
