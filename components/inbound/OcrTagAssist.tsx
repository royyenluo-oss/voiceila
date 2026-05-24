"use client";

import Image from "next/image";
import { useCallback, useRef, useState, type ChangeEvent, type Dispatch, type SetStateAction } from "react";
import type { InboundLineDraft } from "@/lib/inbound-types";
import { STABLE_INBOUND_FIRST_ROW_ID } from "@/lib/inbound-types";
import { buildInboundLinePatchFromOcrTag } from "@/lib/ocr-tag/apply-ocr-tag-to-line";
import type { OcrTagPipelineDebug } from "@/lib/ocr-tag/pipeline-debug";
import type { OcrTagJson } from "@/lib/ocr-tag/tag-json";
import { useOcrTagLog } from "./OcrTagLogContext";

type ProductType = { id: string; name: string };

type BannerKind = "info" | "error" | "success";

type Props = {
  targetRowId?: string;
  defaultTypeId: string;
  productTypes: ProductType[];
  setLines: Dispatch<SetStateAction<InboundLineDraft[]>>;
  setBanner: (text: string, kind: BannerKind) => void;
};

/** 与本地 OCR 服务一致：长边≤1024、JPEG 压缩，仅缩小不放大 */
const OCR_MAX_EDGE = 1024;
const OCR_JPEG_QUALITY = 0.85;
const OCR_MAX_BYTES = 900_000;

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
    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", quality)
    );
    if (blob && blob.size <= OCR_MAX_BYTES) return blob;
    quality -= 0.05;
  }
  const last: Blob | null = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", 0.75)
  );
  if (!last) throw new Error("图片处理失败");
  return last;
}

/** 首次 Paddle 识别可能超过 60s，前端留足等待时间 */
const OCR_FETCH_TIMEOUT_MS = 300_000;

function formatOcrFetchError(e: unknown): string {
  if (e instanceof DOMException && (e.name === "AbortError" || e.name === "TimeoutError")) {
    return "识别超时（首次可能需下载模型），请确认已运行 npm run ocr:serve 后重试";
  }
  if (e instanceof Error) {
    if (/aborted due to timeout/i.test(e.message)) {
      return "识别超时（本地 OCR 较慢或首次加载模型），请稍后重试";
    }
    return e.message;
  }
  return "识别异常";
}

/** 让 React 先绘制「识别中」再跑图片压缩等耗时操作 */
function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

export function OcrTagAssist({
  targetRowId = STABLE_INBOUND_FIRST_ROW_ID,
  defaultTypeId,
  productTypes,
  setLines,
  setBanner,
}: Props) {
  const { pushLog, openPanel } = useOcrTagLog();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const [ocrText, setOcrText] = useState("");
  const [lastJson, setLastJson] = useState<OcrTagJson | null>(null);

  const clearPreview = useCallback(() => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setOcrText("");
    setLastJson(null);
  }, [previewUrl]);

  const onPickFile = useCallback(() => {
    setBanner("", "info");
    inputRef.current?.click();
  }, [setBanner]);

  const applyJsonToLine = useCallback(
    (json: OcrTagJson) => {
      const patch = buildInboundLinePatchFromOcrTag(json, productTypes, defaultTypeId);
      setLines((prev) => {
        const rowId =
          prev.some((l) => l.rowId === targetRowId) ? targetRowId : prev[0]?.rowId ?? targetRowId;
        return prev.map((line) => (line.rowId === rowId ? { ...line, ...patch } : line));
      });
    },
    [defaultTypeId, productTypes, setLines, targetRowId]
  );

  const recordLog = useCallback(
    (log: OcrTagPipelineDebug | undefined, error?: string) => {
      if (log) {
        pushLog({ ...log, id: crypto.randomUUID(), error });
        return;
      }
      if (!error) return;
      pushLog({
        id: crypto.randomUUID(),
        at: new Date().toISOString(),
        step: "reparse-ocr-tag",
        model: "—",
        paddle: { fullText: "", lines: [] },
        qwen: { system: "", user: "" },
        final: { sku: "", name: "", color: "", size: "", price: "", category: "" },
        error,
      });
    },
    [pushLog]
  );

  const parseFromText = useCallback(
    async (text: string) => {
      const res = await fetch("/api/ocr-tag/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        data?: OcrTagJson;
        log?: OcrTagPipelineDebug;
        error?: string;
      } | null;
      if (!res.ok || !payload?.ok || !payload.data) {
        recordLog(payload?.log, payload?.error ?? `解析失败（HTTP ${res.status}）`);
        throw new Error(payload?.error ?? `解析失败（HTTP ${res.status}）`);
      }
      recordLog(payload.log);
      return payload.data;
    },
    [recordLog]
  );

  const onFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file || !file.type.startsWith("image/")) {
        setBanner("请选择图片文件", "error");
        return;
      }

      setRecognizing(true);
      setBanner("识别中，请稍候（首次可能需 1～3 分钟下载模型）…", "info");
      await yieldToPaint();

      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setOcrText("");
      setLastJson(null);
      setPreviewUrl(URL.createObjectURL(file));

      try {
        const blob = await prepareTagImageForOcr(file);
        const body = new FormData();
        body.append("file", blob, "inbound-tag.jpg");

        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), OCR_FETCH_TIMEOUT_MS);
        const res = await fetch("/api/ocr-tag", { method: "POST", body, signal: controller.signal });
        window.clearTimeout(timer);

        const payload = (await res.json().catch(() => null)) as {
          ok?: boolean;
          data?: OcrTagJson;
          ocrText?: string;
          log?: OcrTagPipelineDebug;
          error?: string;
        } | null;
        if (!res.ok || !payload?.ok || !payload.data) {
          const errMsg = payload?.error ?? `识别失败（HTTP ${res.status}）`;
          recordLog(payload?.log, errMsg);
          setBanner(errMsg, "error");
          return;
        }
        recordLog(payload.log);
        if (typeof payload.ocrText === "string") setOcrText(payload.ocrText);
        setLastJson(payload.data);
        applyJsonToLine(payload.data);
        setBanner("已识别并回填；请核对下方「识别原文」，不对可改后点「重新解析」", "success");
      } catch (e) {
        const display = formatOcrFetchError(e);
        recordLog(undefined, display);
        setBanner(display, "error");
      } finally {
        setRecognizing(false);
      }
    },
    [applyJsonToLine, previewUrl, recordLog, setBanner]
  );

  const onReparse = useCallback(async () => {
    const t = ocrText.trim();
    if (!t) {
      setBanner("请先上传图片或填写识别原文", "error");
      return;
    }
    setRecognizing(true);
    try {
      const data = await parseFromText(t);
      setLastJson(data);
      applyJsonToLine(data);
      setBanner("已根据修改后的原文重新解析并回填", "success");
    } catch (e) {
      setBanner(e instanceof Error ? e.message : "重新解析失败", "error");
    } finally {
      setRecognizing(false);
    }
  }, [applyJsonToLine, ocrText, parseFromText, setBanner]);

  return (
    <section className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-800">吊牌 / 单据 AI 识别</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            建议正对吊牌、光线充足、填满画面。识别后可编辑原文再「重新解析」。
            {recognizing ? (
              <span className="ml-1 font-medium text-indigo-700">正在识别，请勿关闭页面…</span>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onFileChange(e)} />
          <button
            type="button"
            onClick={openPanel}
            className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
          >
            查看识别日志
          </button>
          <button
            type="button"
            disabled={recognizing}
            onClick={onPickFile}
            className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-sm font-medium text-indigo-800 shadow-sm hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {recognizing ? "识别中…" : "上传图片识别"}
          </button>
          {ocrText ? (
            <button
              type="button"
              disabled={recognizing}
              onClick={() => void onReparse()}
              className="rounded-lg border border-indigo-300 bg-indigo-600 px-3 py-2 text-sm text-white disabled:opacity-50"
            >
              重新解析
            </button>
          ) : null}
          {previewUrl ? (
            <button
              type="button"
              disabled={recognizing}
              onClick={clearPreview}
              className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 disabled:opacity-50"
            >
              清除
            </button>
          ) : null}
        </div>
      </div>
      {previewUrl ? (
        <div className="mt-3">
          <p className="mb-1 text-xs text-gray-500">预览</p>
          <Image
            src={previewUrl}
            alt="待识别预览"
            width={400}
            height={160}
            unoptimized
            className="max-h-40 w-auto max-w-full rounded-lg border border-gray-200 object-contain"
          />
        </div>
      ) : null}
      {ocrText || lastJson ? (
        <label className="mt-3 block text-xs text-gray-600">
          识别原文（可手工修改后再点「重新解析」）
          <textarea
            value={ocrText}
            onChange={(e) => setOcrText(e.target.value)}
            rows={5}
            className="mt-1 w-full rounded-lg border border-gray-300 bg-white p-2 font-mono text-xs leading-relaxed"
          />
        </label>
      ) : null}
    </section>
  );
}
