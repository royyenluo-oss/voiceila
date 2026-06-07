import type { InboundLineDraft, InboundSizeMode, LetterSizeKey, SizeKey } from "@/lib/inbound-types";
import { LETTER_SIZES, STOCK_SIZES, emptyLetterSizeQty, emptySizeQty } from "@/lib/inbound-types";

export type { InboundSizeMode, LetterSizeKey };
export { LETTER_SIZES, emptyLetterSizeQty };

const LETTER_SET = new Set<string>(LETTER_SIZES);
const NUMERIC_GRID = new Set<string>(STOCK_SIZES);

const LETTER_ALIASES: Record<string, LetterSizeKey> = {
  XXS: "XS",
  XXXL: "3XL",
  XXXXL: "3XL",
  "4XL": "3XL",
  "5XL": "3XL",
  F: "均码",
  F码: "均码",
  均码: "均码",
  ONE: "均码",
  FREE: "均码",
  加大码: "XL",
  特大码: "XXL",
};

export function normalizeLetterSize(raw: string): LetterSizeKey | null {
  const t = raw.trim().toUpperCase();
  if (!t) return null;
  if (LETTER_SET.has(t as LetterSizeKey)) return t as LetterSizeKey;
  const alias = LETTER_ALIASES[t] ?? LETTER_ALIASES[raw.trim()];
  if (alias) return alias;
  if (/^均码$/i.test(raw.trim())) return "均码";
  if (/^[SMLX]{1,3}$/i.test(t)) {
    const u = t.toUpperCase();
    if (LETTER_SET.has(u as LetterSizeKey)) return u as LetterSizeKey;
  }
  return null;
}

export function isLetterSizeToken(raw: string): boolean {
  return normalizeLetterSize(raw) !== null;
}

export function extractLetterSizeFromText(raw: string): LetterSizeKey | null {
  const paren = raw.match(/[\(（]\s*(XXS|XS|S|M|L|XL|XXL|XXXL|3XL|4XL|5XL|均码|F码)\s*[\)）]/i);
  if (paren?.[1]) return normalizeLetterSize(paren[1]);
  return null;
}

export function detectSizeModeFromText(sizeRaw: string): InboundSizeMode {
  const t = sizeRaw.trim();
  if (!t) return "numeric";
  if (normalizeLetterSize(t)) return "letter";
  if (/^\d{2,3}$/.test(t) && NUMERIC_GRID.has(t)) return "numeric";
  if (/^\d{3}\/\d{2,3}[A-Z]?$/i.test(t)) return "letter";
  if (/[A-Za-z]/.test(t) && !/^\d+$/.test(t)) return "letter";
  return "numeric";
}

function tokenizeSizes(sizeField: string): string[] {
  if (!sizeField.trim()) return [];
  return sizeField
    .split(/[,，、/|;\s-]+/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 识别尺码写入对应网格；返回建议展示模式 */
export function applyRecognitionSizeToLine(
  line: Pick<InboundLineDraft, "sizeQty" | "letterSizeQty" | "sizeMode" | "dictFields">,
  sizeField: string
): InboundSizeMode {
  const explicitLetter = extractLetterSizeFromText(sizeField);
  if (explicitLetter) {
    line.sizeMode = "letter";
    line.letterSizeQty[explicitLetter] = Math.max(line.letterSizeQty[explicitLetter] ?? 0, 1);
    if (line.dictFields) line.dictFields.size = explicitLetter;
    return "letter";
  }

  const tokens = tokenizeSizes(sizeField);
  let mode: InboundSizeMode = detectSizeModeFromText(sizeField);

  for (const tok of tokens) {
    const letter = normalizeLetterSize(tok);
    if (letter) {
      mode = "letter";
      line.letterSizeQty[letter] = Math.max(line.letterSizeQty[letter] ?? 0, 1);
      continue;
    }
    const digits = tok.replace(/[^\d]/g, "");
    if (digits && NUMERIC_GRID.has(digits)) {
      mode = "numeric";
      line.sizeQty[digits as SizeKey] = Math.max(line.sizeQty[digits as SizeKey] ?? 0, 1);
      continue;
    }
    if (/^\d{3}\/\d{2,3}[A-Z]?$/i.test(tok)) {
      mode = "letter";
      const inferred = inferLetterFromBodySize(tok);
      if (inferred) line.letterSizeQty[inferred] = Math.max(line.letterSizeQty[inferred] ?? 0, 1);
    }
  }

  if (mode === "letter" && line.dictFields) {
    const primary = tokens.find((t) => normalizeLetterSize(t)) ?? sizeField.trim();
    if (primary) line.dictFields.size = primary.toUpperCase();
  } else if (tokens.length && line.dictFields) {
    line.dictFields.size = tokens[0];
  }

  line.sizeMode = mode;
  return mode;
}

/** 165/68A 等体型码粗略映射为字母码（仅辅助展示） */
function inferLetterFromBodySize(body: string): LetterSizeKey | null {
  const m = body.match(/^(\d{3})\/(\d{2,3})/i);
  if (!m) return null;
  const height = Number(m[1]);
  if (height >= 175) return "XL";
  if (height >= 170) return "L";
  if (height >= 165) return "M";
  if (height >= 160) return "S";
  return "XS";
}

export function totalInboundQty(line: InboundLineDraft): number {
  if (line.sizeMode === "letter") {
    return LETTER_SIZES.reduce((s, k) => s + (line.letterSizeQty[k] ?? 0), 0);
  }
  return STOCK_SIZES.reduce((s, k) => s + (line.sizeQty[k] ?? 0), 0);
}

export function lineHasInboundQty(line: InboundLineDraft): boolean {
  return totalInboundQty(line) > 0;
}

export function switchLineSizeMode(line: InboundLineDraft, mode: InboundSizeMode): InboundLineDraft {
  return {
    ...line,
    sizeMode: mode,
    sizeQty: mode === "numeric" ? { ...line.sizeQty } : emptySizeQty(),
    letterSizeQty: mode === "letter" ? { ...line.letterSizeQty } : emptyLetterSizeQty(),
  };
}
