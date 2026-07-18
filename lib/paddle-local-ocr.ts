import { safeOutboundFetch, type OutboundUrlPolicy } from "@/lib/security/outbound-url";

const PADDLE_POLICY: OutboundUrlPolicy = {
  service: "paddle-ocr",
  allowedHosts: ["127.0.0.1", "localhost"],
  allowPrivate: true,
};

/** 转发单张图片到本地 PaddleOCR HTTP 服务 */

export type PaddleOcrLineItem = {
  index: number;
  text: string;
  score?: number;
};

export type PaddleOcrResult = {
  text: string;
  lines: PaddleOcrLineItem[];
};

function parsePaddleJson(j: unknown): PaddleOcrResult {
  if (typeof j === "string") {
    return { text: j, lines: j.split(/\r?\n/).filter(Boolean).map((text, i) => ({ index: i + 1, text })) };
  }
  if (!j || typeof j !== "object") {
    return { text: JSON.stringify(j), lines: [] };
  }
  const o = j as Record<string, unknown>;
  const text =
    (typeof o.text === "string" && o.text) ||
    (typeof o.data === "string" && o.data) ||
    (typeof o.result === "string" && o.result) ||
    (typeof o.content === "string" && o.content) ||
    "";
  let lines: PaddleOcrLineItem[] = [];
  if (Array.isArray(o.lines)) {
    lines = o.lines
      .map((item, i) => {
        if (!item || typeof item !== "object") return null;
        const row = item as Record<string, unknown>;
        const t = String(row.text ?? "").trim();
        if (!t) return null;
        const out: PaddleOcrLineItem = { index: Number(row.index) || i + 1, text: t };
        if (typeof row.score === "number") out.score = row.score;
        return out;
      })
      .filter((x): x is PaddleOcrLineItem => x !== null);
  }
  if (!lines.length && text) {
    lines = text.split(/\r?\n/).filter(Boolean).map((line, i) => ({ index: i + 1, text: line }));
  }
  return { text, lines };
}

export async function forwardImageToPaddleOcr(
  file: File,
  ocrBaseUrl: string,
  timeoutMs: number
): Promise<PaddleOcrResult> {
  const base = ocrBaseUrl.replace(/\/$/, "");
  const url = `${base}/api/ocr`;
  const fd = new FormData();
  fd.append("file", file, file.name || "upload.jpg");

  const res = await safeOutboundFetch(url, {
    method: "POST",
    body: fd,
    signal: AbortSignal.timeout(timeoutMs),
  }, PADDLE_POLICY);
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`本地 OCR 服务异常 ${res.status}${t ? `：${t.slice(0, 200)}` : ""}`);
  }
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const j: unknown = await res.json().catch(() => null);
    return parsePaddleJson(j);
  }
  const text = await res.text();
  return parsePaddleJson(text);
}

/** @deprecated 使用 forwardImageToPaddleOcr 获取逐行结果 */
export async function forwardImageToPaddleOcrText(
  file: File,
  ocrBaseUrl: string,
  timeoutMs: number
): Promise<string> {
  const r = await forwardImageToPaddleOcr(file, ocrBaseUrl, timeoutMs);
  return r.text;
}
