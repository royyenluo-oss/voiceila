import { sanitizeColorField } from "./color-sanitize";
import { parseTagFieldsFromOcrText } from "./parse-tag-from-ocr-text";
import type { OcrTagJson } from "./tag-json";
import { emptyOcrTagJson } from "./tag-json";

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

  if (r && STOCK_SIZES.includes(r)) {
    if (!l || (l !== r && /^1[0-9]$/.test(l))) return r;
  }

  for (const sz of STOCK_SIZES) {
    if (ocr.includes(`尺码`) && ocr.includes(sz) && (!l || /^1[0-9]$/.test(l) || l === "16" && sz === "100")) {
      if (ocr.match(new RegExp(`尺码[:：]?${sz}|${sz}(?:码|号|#)`))) return sz;
    }
  }

  if (l && STOCK_SIZES.includes(l)) return l;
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

function fixBarcode(llm: string, rule: string): string {
  const l = llm.replace(/\D/g, "").trim();
  const r = rule.replace(/\D/g, "").trim();
  if (l.length >= 8) return l;
  if (r.length >= 8) return r;
  return l || r;
}

/** 合并大模型结果 + 规则解析，纠正吊牌常见误识别 */
export function mergeOcrTagResult(llm: OcrTagJson, ocrText: string): OcrTagJson {
  const rules = parseTagFieldsFromOcrText(ocrText);
  const out = emptyOcrTagJson();

  out.sku = fixSku(llm.sku, rules.sku ?? "");
  out.name = preferNonEmpty(llm.name, rules.name ?? "");
  out.color = sanitizeColorField(preferNonEmpty(llm.color, rules.color ?? ""));
  out.size = fixSize(llm.size, rules.size ?? "", ocrText);
  out.price = preferNonEmpty(llm.price, rules.price ?? "");
  out.category = preferNonEmpty(llm.category, rules.category ?? "") || "服饰";
  out.barcode = fixBarcode(llm.barcode, rules.barcode ?? "");

  if (BAD_SKU.test(out.name) && rules.name) out.name = rules.name;
  if (out.name && /^检验/.test(out.name) && rules.name) out.name = rules.name;

  return out;
}
