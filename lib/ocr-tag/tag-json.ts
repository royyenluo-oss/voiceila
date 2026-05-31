export type OcrTagJson = {
  sku: string;
  name: string;
  color: string;
  size: string;
  price: string;
  category: string;
  barcode: string;
};

const ALLOWED_KEYS = new Set(["sku", "name", "color", "size", "price", "category", "barcode"]);

export function emptyOcrTagJson(): OcrTagJson {
  return { sku: "", name: "", color: "", size: "", price: "", category: "", barcode: "" };
}

/** 从大模型返回文本中截取 JSON 对象并校验键集合 */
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
  const obj = parsed as Record<string, unknown>;
  const keys = Object.keys(obj);
  for (const k of keys) {
    if (!ALLOWED_KEYS.has(k)) {
      throw new Error(`存在不允许的字段：${k}`);
    }
  }
  const out = emptyOcrTagJson();
  const orderedKeys: (keyof OcrTagJson)[] = ["sku", "name", "color", "size", "price", "category", "barcode"];
  for (const k of orderedKeys) {
    const v = obj[k];
    out[k] = typeof v === "string" ? v : v == null ? "" : String(v);
  }
  return out;
}
