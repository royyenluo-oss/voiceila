import { pickBestBarcodeFromOcrText } from "./barcode-parse";
import {
  extractColorFromOcrText,
  isValidColorText,
  mergeColorCodeAndName,
  sanitizeColorField,
} from "./color-sanitize";
import { parseTagFieldsFromOcrText } from "./parse-tag-from-ocr-text";
import type { OcrTagJson } from "./tag-json";
import { emptyOcrTagJson, extractBarcodeFromModelRaw } from "./tag-json";
import { detectSizeModeFromText, extractLetterSizeFromText, normalizeLetterSize } from "@/lib/inbound-size-grid";

const BAD_SKU =
  /^(检验|质检|合格|执行|标准|品名|颜色|尺码|吊牌|零售|成分|面料|产地|厂址|等级|安全|类别|检验员|质检员)$/i;

const STOCK_SIZES = ["80", "90", "100", "110", "120", "130"];

function preferNonEmpty(primary: string, fallback: string) {
  const p = primary.trim();
  if (p) return p;
  return fallback.trim();
}

function fixSize(llmSize: string, ruleSize: string, ocrText: string): string {
  const l = llmSize.trim();
  const r = ruleSize.trim();
  const ocr = ocrText.replace(/\s/g, "");

  const ocrLetter = extractLetterSizeFromText(ocrText);
  if (ocrLetter) return ocrLetter;

  if (r && STOCK_SIZES.includes(r)) {
    if (!l || (l !== r && /^1[0-9]$/.test(l))) return r;
  }

  if (r && normalizeLetterSize(r)) return normalizeLetterSize(r)!;
  if (l && normalizeLetterSize(l)) return normalizeLetterSize(l)!;

  for (const sz of STOCK_SIZES) {
    if (ocr.includes(`尺码`) && ocr.includes(sz) && (!l || /^1[0-9]$/.test(l) || (l === "16" && sz === "100"))) {
      if (ocr.match(new RegExp(`尺码[:：]?${sz}|${sz}(?:码|号|#)`))) return sz;
    }
  }

  const lines = ocrText.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  for (const line of lines) {
    const fromLine = extractLetterSizeFromText(line);
    if (fromLine) return fromLine;
    if (/^(XXS|XS|S|M|L|XL|XXL|XXXL|3XL|4XL|5XL|均码|F码)$/i.test(line)) {
      return normalizeLetterSize(line) ?? line.toUpperCase();
    }
  }

  if (l && STOCK_SIZES.includes(l)) return l;
  if (r) return r;
  return l;
}

function fixColor(llmColor: string, ruleColor: string, ocrText: string): string {
  const ocrColor = extractColorFromOcrText(ocrText);
  const l = sanitizeColorField(llmColor);
  const r = sanitizeColorField(ruleColor);

  if (ocrColor && isValidColorText(ocrColor)) {
    if (!l || !isValidColorText(l) || /^\d{2,4}$/.test(l)) return ocrColor;
    if (/[\u4e00-\u9fff]/.test(ocrColor) && /^\d{2,4}$/.test(l)) return mergeColorCodeAndName(l, ocrColor);
    return ocrColor;
  }

  if (isValidColorText(r)) {
    if (isValidColorText(l) && /^\d{2,4}$/.test(l) && /[\u4e00-\u9fff]/.test(r)) {
      return mergeColorCodeAndName(l, r);
    }
    return r;
  }

  if (isValidColorText(l)) return l;
  return r;
}

function fixSku(llmSku: string, ruleSku: string): string {
  const l = llmSku.trim();
  const r = ruleSku.trim();
  if (l && !BAD_SKU.test(l) && /[A-Za-z0-9]/.test(l) && l.length >= 3) return l;
  if (r && !BAD_SKU.test(r)) return r;
  if (l && !BAD_SKU.test(l)) return l;
  return "";
}

function fixBarcode(llm: string, rule: string, ocrText: string): string {
  return pickBestBarcodeFromOcrText(ocrText, llm, rule);
}

/** 合并大模型结果 + 规则解析，纠正吊牌常见误识别 */
export function mergeOcrTagResult(llm: OcrTagJson, ocrText: string, modelRaw?: string): OcrTagJson {
  const rules = parseTagFieldsFromOcrText(ocrText);
  const out = emptyOcrTagJson();
  const llmBarcode =
    llm.barcode.trim() || (modelRaw ? extractBarcodeFromModelRaw(modelRaw) : "");

  out.sku = fixSku(llm.sku, rules.sku ?? "");
  out.name = preferNonEmpty(llm.name, rules.name ?? "");
  out.color = fixColor(llm.color, rules.color ?? "", ocrText);
  out.size = fixSize(llm.size, rules.size ?? "", ocrText);
  out.price = preferNonEmpty(llm.price, rules.price ?? "");
  out.category = preferNonEmpty(llm.category, rules.category ?? "") || "服饰";
  out.barcode = fixBarcode(llmBarcode, rules.barcode ?? "", ocrText);

  if (BAD_SKU.test(out.name) && rules.name) out.name = rules.name;
  if (out.name && /^检验/.test(out.name) && rules.name) out.name = rules.name;

  return out;
}

export { detectSizeModeFromText };
