import { sanitizeColorField } from "./color-sanitize";
import { parseTagFieldsFromOcrText } from "./parse-tag-from-ocr-text";
import type { OcrTagJson } from "./tag-json";
import { emptyOcrTagJson, extractBarcodeFromModelRaw } from "./tag-json";

const BAD_SKU =
  /^(检验|质检|合格|执行|标准|品名|颜色|尺码|吊牌|零售|成分|面料|产地|厂址|等级|安全|类别|检验员|质检员)$/i;

const STOCK_SIZES = ["80", "90", "100", "110", "120", "130"];
const LETTER_SIZES = /^(XXS|XS|S|M|L|XL|XXL|XXXL|XXXXL|4XL|5XL|均码|F码|加大码|特大码|大号|中号|小号)$/i;

function preferNonEmpty(primary: string, fallback: string) {
  const p = primary.trim();
  if (p) return p;
  return fallback.trim();
}

function fixSize(llmSize: string, ruleSize: string, ocrText: string): string {
  const l = llmSize.trim();
  const r = ruleSize.trim();
  const ocr = ocrText.replace(/\s/g, "");

  if (r && STOCK_SIZES.includes(r)) {
    if (!l || (l !== r && /^1[0-9]$/.test(l))) return r;
  }

  for (const sz of STOCK_SIZES) {
    if (ocr.includes(`尺码`) && ocr.includes(sz) && (!l || /^1[0-9]$/.test(l) || l === "16" && sz === "100")) {
      if (ocr.match(new RegExp(`尺码[:：]?${sz}|${sz}(?:码|号|#)`))) return sz;
    }
  }

  if (l && STOCK_SIZES.includes(l)) return l;
  if (l && LETTER_SIZES.test(l)) return l.toUpperCase() === "大号" || l === "大号" ? "大号" : l;
  if (r && LETTER_SIZES.test(r)) return r;
  if (r) return r;
  return l;
}

function fixSku(llmSku: string, ruleSku: string): string {
  const l = llmSku.trim();
  const r = ruleSku.trim();
  if (l && !BAD_SKU.test(l) && /[A-Za-z0-9]/.test(l) && l.length >= 3) return l;
  if (r && !BAD_SKU.test(r)) return r;
  if (l && !BAD_SKU.test(l)) return l;
  return "";
}

function normalizeBarcodeToken(raw: string): string {
  return raw.replace(/\s/g, "").trim();
}

function pickBarcodeToken(raw: string): string {
  const s = normalizeBarcodeToken(raw);
  if (!s) return "";
  const alnum = s.replace(/[^A-Za-z0-9\-]/g, "");
  if (alnum.length >= 8) return alnum;
  return s.length >= 6 ? s : "";
}

/** 支持纯数字 EAN 与含字母的 Code128 等条码 */
function fixBarcode(llm: string, rule: string): string {
  const l = pickBarcodeToken(llm);
  const r = pickBarcodeToken(rule);
  if (l.length >= 8) return l;
  if (r.length >= 8) return r;
  return l || r;
}

/** 合并大模型结果 + 规则解析，纠正吊牌常见误识别 */
export function mergeOcrTagResult(llm: OcrTagJson, ocrText: string, modelRaw?: string): OcrTagJson {
  const rules = parseTagFieldsFromOcrText(ocrText);
  const out = emptyOcrTagJson();
  const llmBarcode =
    llm.barcode.trim() || (modelRaw ? extractBarcodeFromModelRaw(modelRaw) : "");

  out.sku = fixSku(llm.sku, rules.sku ?? "");
  out.name = preferNonEmpty(llm.name, rules.name ?? "");
  out.color = sanitizeColorField(preferNonEmpty(llm.color, rules.color ?? ""));
  out.size = fixSize(llm.size, rules.size ?? "", ocrText);
  out.price = preferNonEmpty(llm.price, rules.price ?? "");
  out.category = preferNonEmpty(llm.category, rules.category ?? "") || "服饰";
  out.barcode = fixBarcode(llmBarcode, rules.barcode ?? "");

  if (BAD_SKU.test(out.name) && rules.name) out.name = rules.name;
  if (out.name && /^检验/.test(out.name) && rules.name) out.name = rules.name;

  return out;
}
