import type { OcrTagJson } from "./tag-json";

const IGNORE_SKU_WORDS = /^(检验|质检|合格|执行|标准|品名|颜色|尺码|吊牌|零售|价格|成分|面料|产地|厂址|等级|安全|类别|GB|ISO|A类|B类|C类|电话|传真)$/i;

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
      "条码",
      "编码",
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
  // 独立行的字母数字货号（非纯中文短词）
  for (const line of lines) {
    if (/[\u4e00-\u9fff]{2,}/.test(line) && !/^\d+$/.test(line)) continue;
    const m = line.match(/\b([A-Z]{0,3}\d{5,14}|\d{8,14}|[A-Za-z]{2,}\d{3,}[A-Za-z0-9\-]*)\b/);
    if (m?.[1] && !IGNORE_SKU_WORDS.test(m[1])) return m[1];
  }
  return "";
}

function extractSizeFromText(full: string): string {
  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  for (const line of lines) {
    const v = pickLineValue(line, ["尺码", "码数", "规格码", "SIZE", "Size", "size"]);
    if (v) {
      const num = v.match(new RegExp(`\\b(${SIZE_NUMBERS.join("|")})\\b`));
      if (num) return num[1];
      const letter = v.match(/\b(XXS|XS|S|M|L|XL|XXL|XXXL|4XL|5XL|均码|F码)\b/i);
      if (letter) return letter[1].toUpperCase();
      const anyNum = v.match(/\b(\d{2,3})\b/);
      if (anyNum) return anyNum[1];
    }
  }
  const joined = full.replace(/\s/g, "");
  const nearSize = joined.match(
    new RegExp(`(?:尺码|码数|SIZE)[:：]?(${SIZE_NUMBERS.join("|")})`, "i")
  );
  if (nearSize) return nearSize[1];
  // 吊牌常见：单独一行 "100" 或 "100码"
  for (const line of lines) {
    const m = line.match(new RegExp(`^(${SIZE_NUMBERS.join("|")})(?:码|#|号)?$`, "i"));
    if (m) return m[1];
  }
  return "";
}

function extractNameFromText(full: string): string {
  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  for (const line of lines) {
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
  }
  return "";
}

function extractColorFromText(full: string): string {
  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  for (const line of lines) {
    const v = pickLineValue(line, ["颜色", "色号", "色调", "色系", "配色", "花色", "COLOR", "Colour"]);
    if (v && v.length >= 1) return v.slice(0, 40);
  }
  const m = full.match(/(?:颜色|色号)[:：\s]*([^\n\r]{1,20})/i);
  if (m?.[1]) return normLine(m[1]);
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

function extractBarcodeFromText(full: string): string {
  const lines = full.split(/\r?\n/).map(normLine).filter(Boolean);
  for (const line of lines) {
    const v = pickLineValue(line, ["条形码", "条码", "EAN", "ean", "UPC", "barcode", "BARCODE"]);
    if (v) {
      const alnum = v.replace(/[^A-Za-z0-9\-]/g, "");
      if (alnum.length >= 8) return alnum;
    }
  }
  const inline = full.match(/(?:条码|条形码|EAN|UPC|barcode)[:：\s]*([A-Za-z0-9\-]{8,24})/i);
  if (inline?.[1]) {
    const alnum = inline[1].replace(/[^A-Za-z0-9]/g, "");
    if (alnum.length >= 8) return alnum;
  }
  const ean = full.match(/\b(69\d{11}|\d{13}|\d{12}|\d{8})\b/);
  if (ean?.[1]) return ean[1];
  const tokens = full.match(/\b[A-Za-z0-9]{10,20}\b/g) ?? [];
  for (const tok of tokens) {
    if (/[A-Za-z]/.test(tok) && /\d/.test(tok)) {
      const alnum = tok.replace(/[^A-Za-z0-9]/g, "");
      if (alnum.length >= 10) return alnum;
    }
  }
  const code128 = full.match(/\b([A-Za-z]{1,4}\d{6,14}[A-Za-z0-9\-]{0,8}|\d{4,}[A-Za-z]\d{6,}[A-Za-z0-9]*)\b/);
  if (code128?.[1]) {
    const alnum = code128[1].replace(/[^A-Za-z0-9]/g, "");
    if (alnum.length >= 8) return alnum;
  }
  return "";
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
