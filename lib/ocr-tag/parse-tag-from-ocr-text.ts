import { pickBestBarcodeCandidate, pickBestBarcodeFromOcrText } from "./barcode-parse";
import type { OcrTagJson } from "./tag-json";
import { extractColorFromOcrText, isValidColorText, mergeColorCodeAndName, sanitizeColorField } from "./color-sanitize";
import { isLetterSizeToken, normalizeLetterSize, extractLetterSizeFromText } from "@/lib/inbound-size-grid";

const IGNORE_SKU_WORDS = /^(检验|质检|合格|执行|标准|品名|颜色|尺码|吊牌|零售|价格|成分|面料|产地|厂址|等级|安全|类别|GB|ISO|A类|B类|C类|电话|传真|编码|设计)$/i;

const SIZE_NUMBERS =
  "50|59|66|73|80|90|100|110|120|130|140|150|160|170|175|180|185|190".split("|");

function normLine(s: string) {
  return s.replace(/\s+/g, " ").trim();
}

function pickLineValue(line: string, keys: string[]): string {
  for (const key of keys) {
    const re = new RegExp(`(?:^|[\\s])${key}\\s*[:：]\\s*(.+)$`, "i");
    const m = line.match(re);
    if (m?.[1]) return normLine(m[1]);
    const re2 = new RegExp(`^${key}\\s+(.+)$`, "i");
    const m2 = line.match(re2);
    if (m2?.[1]) return normLine(m2[1]);
  }
  return "";
}

function extractSkuFromText(full: string): string {
  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  for (const line of lines) {
    const v = pickLineValue(line, [
      "SKU",
      "sku",
      "货号",
      "款号",
      "商品编号",
      "产品编号",
      "型号",
      "款码",
      "货码",
      "品号",
    ]);
    if (v && !IGNORE_SKU_WORDS.test(v) && /[A-Za-z0-9]/.test(v)) {
      const code = v.match(/[A-Za-z0-9][A-Za-z0-9\-_/]{2,40}/)?.[0];
      if (code && !IGNORE_SKU_WORDS.test(code)) return code;
    }
  }
  for (const line of lines) {
    if (/[\u4e00-\u9fff]{2,}/.test(line) && !/^\d+$/.test(line)) continue;
    if (/条码|条形码|EAN/i.test(line)) continue;
    const m = line.match(/\b([A-Z]{0,3}\d{5,14}|\d{8,14}|[A-Za-z]{2,}\d{3,}[A-Za-z0-9\-]*)\b/);
    if (m?.[1] && !IGNORE_SKU_WORDS.test(m[1])) return m[1];
  }
  return "";
}

function parseSizeFieldValue(v: string): string {
  const letter = extractLetterSizeFromText(v);
  if (letter) return letter === "均码" ? "均码" : letter;
  const letterOnly = normalizeLetterSize(v);
  if (letterOnly) return letterOnly === "均码" ? "均码" : letterOnly;
  const num = v.match(new RegExp(`\\b(${SIZE_NUMBERS.join("|")})\\b`));
  if (num) return num[1];
  const anyNum = v.match(/\b(\d{2,3})\b/);
  if (anyNum) return anyNum[1];
  if (/^\d{3}\/\d{2,3}[A-Z]?$/i.test(v.trim())) return v.trim().toUpperCase();
  return v.trim();
}

function extractSizeFromText(full: string): string {
  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  for (const line of lines) {
    const v = pickLineValue(line, [
      "尺码",
      "码数",
      "规格码",
      "号型",
      "SIZE",
      "Size",
      "size",
    ]);
    if (v) {
      const parsed = parseSizeFieldValue(v);
      if (parsed) return parsed;
    }
  }

  for (const line of lines) {
    const letter = extractLetterSizeFromText(line);
    if (letter) return letter === "均码" ? "均码" : letter;
    const letterOnly = line.match(/^(XXS|XS|S|M|L|XL|XXL|XXXL|3XL|4XL|5XL|均码|F码)$/i);
    if (letterOnly) {
      const n = normalizeLetterSize(letterOnly[1]);
      return n ?? letterOnly[1].toUpperCase();
    }
    if (/^\d{3}\/\d{2,3}[A-Z]?(\s*[\(（][XSML]{1,3}[\)）])?$/i.test(line)) {
      const fromLine = extractLetterSizeFromText(line);
      if (fromLine) return fromLine;
      return line.replace(/\s*[\(（][^)）]+[\)）]\s*$/g, "").trim().toUpperCase();
    }
  }

  const joined = full.replace(/\s/g, "");
  const nearSize = joined.match(
    new RegExp(`(?:尺码|码数|SIZE)[:：]?(${SIZE_NUMBERS.join("|")})`, "i")
  );
  if (nearSize) return nearSize[1];

  for (const line of lines) {
    const m = line.match(new RegExp(`^(${SIZE_NUMBERS.join("|")})(?:码|#|号)?$`, "i"));
    if (m) return m[1];
  }
  return "";
}

function extractNameFromText(full: string): string {
  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const v = pickLineValue(line, [
      "品名",
      "产品名称",
      "商品名称",
      "名称",
      "款名",
      "款式",
      "货品名称",
      "商品品名",
    ]);
    if (v && v.length >= 2 && !IGNORE_SKU_WORDS.test(v)) return v.slice(0, 80);
    if (/^品名[：:]?$/.test(line) || /^产品名称[：:]?$/.test(line)) {
      const next = lines[i + 1];
      if (next && /[\u4e00-\u9fff]{2,}/.test(next) && !IGNORE_SKU_WORDS.test(next)) {
        return next.slice(0, 80);
      }
    }
  }
  return "";
}

function extractColorFromText(full: string): string {
  const fromOcr = extractColorFromOcrText(full);
  if (fromOcr) return fromOcr;
  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  for (const line of lines) {
    const v = pickLineValue(line, ["颜色", "色号", "色调", "色系", "配色", "花色", "COLOR", "Colour"]);
    if (v && isValidColorText(v)) return sanitizeColorField(v).slice(0, 40);
  }
  return "";
}

function extractPriceFromText(full: string): string {
  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  for (const line of lines) {
    const v = pickLineValue(line, [
      "吊牌价",
      "统一零售价",
      "零售价",
      "售价",
      "卖价",
      "价格",
      "标价",
      "定价",
      "挂牌价",
      "建议零售价",
      "指导价",
      "RMB",
    ]);
    if (v) {
      const n = v.replace(/,/g, "").match(/(\d+(?:\.\d{1,2})?)/);
      if (n) return n[1];
    }
  }
  const money =
    full.match(/[￥¥]\s*(\d+(?:\.\d{1,2})?)/) ||
    full.match(/(\d+(?:\.\d{1,2})?)\s*元/) ||
    full.match(/(?:吊牌价|零售价|售价)[:：\s]*(\d+(?:\.\d{1,2})?)/i);
  if (money?.[1]) return money[1];
  return "";
}

/** 条码：优先独立行 EAN 数字（扫码枪值），其次有效字母数字码 */
function extractBarcodeFromText(full: string): string {
  const fromEanLines = pickBestBarcodeFromOcrText(full);
  if (fromEanLines) return fromEanLines;

  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  const candidates: string[] = [];

  for (const line of lines) {
    const v = pickLineValue(line, ["条形码", "条码", "EAN", "ean", "UPC", "barcode", "BARCODE"]);
    if (v) candidates.push(v);
  }

  for (const line of lines) {
    if (/条码|条形码|EAN|UPC/i.test(line)) continue;
    const compact = line.replace(/\s/g, "");
    if (/^[A-Za-z0-9]{6,32}$/.test(compact)) candidates.push(compact);
  }

  return pickBestBarcodeCandidate(...candidates);
}

/** 从 OCR 纯文本用规则提取吊牌字段（大模型失败或填错时的兜底） */
export function parseTagFieldsFromOcrText(rawText: string): Partial<OcrTagJson> {
  const full = rawText.trim();
  if (!full) return {};
  return {
    sku: extractSkuFromText(full),
    name: extractNameFromText(full),
    color: extractColorFromText(full),
    size: extractSizeFromText(full),
    price: extractPriceFromText(full),
    category: "",
    barcode: extractBarcodeFromText(full),
  };
}

export { mergeColorCodeAndName, isLetterSizeToken };
