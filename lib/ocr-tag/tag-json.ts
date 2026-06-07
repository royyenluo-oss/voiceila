import { pickBestBarcodeCandidate } from "./barcode-parse";

export type OcrTagJson = {
  sku: string;
  name: string;
  color: string;
  size: string;
  price: string;
  category: string;
  barcode: string;
};

const CANONICAL_KEYS: (keyof OcrTagJson)[] = ["sku", "name", "color", "size", "price", "category", "barcode"];

/** 模型可能返回中文或别名键，统一映射到标准英文字段 */
const FIELD_KEY_ALIASES: Record<string, keyof OcrTagJson> = {
  sku: "sku",
  SKU: "sku",
  货号: "sku",
  款号: "sku",
  商品编号: "sku",
  产品编号: "sku",
  编码: "sku",
  name: "name",
  品名: "name",
  商品名称: "name",
  产品名称: "name",
  名称: "name",
  款名: "name",
  color: "color",
  颜色: "color",
  色号: "color",
  size: "size",
  尺码: "size",
  码数: "size",
  price: "price",
  吊牌价: "price",
  零售价: "price",
  售价: "price",
  价格: "price",
  卖价: "price",
  category: "category",
  类目: "category",
  商品类型: "category",
  类型: "category",
  barcode: "barcode",
  条码: "barcode",
  条形码: "barcode",
  EAN: "barcode",
  ean: "barcode",
  UPC: "barcode",
  upc: "barcode",
};

export function emptyOcrTagJson(): OcrTagJson {
  return { sku: "", name: "", color: "", size: "", price: "", category: "", barcode: "" };
}

function resolveCanonicalKey(rawKey: string): keyof OcrTagJson | null {
  const k = rawKey.trim();
  if (!k) return null;
  if (FIELD_KEY_ALIASES[k]) return FIELD_KEY_ALIASES[k];
  const lower = k.toLowerCase();
  if (FIELD_KEY_ALIASES[lower]) return FIELD_KEY_ALIASES[lower];
  if ((CANONICAL_KEYS as string[]).includes(k)) return k as keyof OcrTagJson;
  if ((CANONICAL_KEYS as string[]).includes(lower)) return lower as keyof OcrTagJson;
  return null;
}

function toFieldString(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return String(v).trim();
}

/** 吊牌价：RMB149.00 → 149.00 */
function normalizePrice(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  const n = s.replace(/^RMB\s*/i, "").replace(/[￥¥,，\s]/g, "").match(/(\d+(?:\.\d{1,2})?)/);
  return n?.[1] ?? s;
}

function assignField(out: OcrTagJson, key: keyof OcrTagJson, value: string) {
  const v = value.trim();
  if (!v) return;
  if (!out[key]) {
    out[key] = key === "price" ? normalizePrice(v) : v;
    return;
  }
  if (key === "barcode" && v.length > out.barcode.length) out.barcode = v;
}

/** 从已解析对象归一化为标准 OcrTagJson（忽略未知键，不抛错） */
export function normalizeOcrTagObject(obj: Record<string, unknown>): OcrTagJson {
  const out = emptyOcrTagJson();
  for (const [rawKey, rawVal] of Object.entries(obj)) {
    const key = resolveCanonicalKey(rawKey);
    if (!key) continue;
    assignField(out, key, toFieldString(rawVal));
  }
  return out;
}

/** 从大模型返回文本中截取 JSON；支持中文键名 */
export function parseOcrTagJsonFromModelText(raw: string): OcrTagJson {
  const text = raw.trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("模型未返回可解析的 JSON");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
  } catch {
    throw new Error("JSON 解析失败");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("JSON 结构无效");
  }
  const out = normalizeOcrTagObject(parsed as Record<string, unknown>);
  const hasAny = CANONICAL_KEYS.some((k) => out[k].trim());
  if (!hasAny) throw new Error("JSON 未包含有效字段");
  return out;
}

/** 解析失败时从原始文本中抠出条码（兜底） */
export function extractBarcodeFromModelRaw(raw: string): string {
  const patterns = [
    /["']?(?:条码|条形码|barcode)["']?\s*[:：]\s*["']?([A-Za-z0-9\-]{6,32})/i,
    /(?:条码|条形码)\s*[:：]\s*([A-Za-z0-9\-]{6,32})/i,
    /["']barcode["']\s*:\s*["']([A-Za-z0-9\-]{6,32})["']/i,
  ];
  const candidates: string[] = [];
  for (const re of patterns) {
    const m = raw.match(re);
    if (m?.[1]) candidates.push(m[1]);
  }
  return pickBestBarcodeCandidate(...candidates);
}
