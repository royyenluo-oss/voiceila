import type { PurchaseListItem, PurchaseListParseResult } from "./types";

function toStr(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

function toQty(v: unknown): number {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

function toPrice(v: unknown): number {
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  if (!Number.isFinite(n) || n < 0) return 0;
  return n;
}

function normalizeItem(raw: Record<string, unknown>): PurchaseListItem | null {
  const name = toStr(raw.name ?? raw.productName ?? raw.产品名称 ?? raw.品名);
  if (!name) return null;
  if (/运费|合计|总计|小计|制单|送货|大写|要货单位/.test(name)) return null;

  const sku = toStr(raw.sku ?? raw.SKU ?? raw.编号 ?? raw.货号);
  let size = toStr(raw.size ?? raw.尺码 ?? raw.码数).replace(/码$/i, "");
  const quantity = toQty(raw.quantity ?? raw.qty ?? raw.数量 ?? raw.件数);
  const costPrice = toPrice(raw.costPrice ?? raw.cost ?? raw.单价 ?? raw.进价 ?? raw.成本价);

  if (quantity <= 0) return null;
  if (costPrice <= 0 && costPrice !== 0) return null;

  return { sku, name, size, quantity, costPrice };
}

export function parsePurchaseListFromModelText(raw: string): PurchaseListParseResult {
  const text = raw.trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("模型未返回可解析的 JSON");

  const parsed = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  const arr = parsed.items ?? parsed.products ?? parsed.lines;
  if (!Array.isArray(arr)) throw new Error("JSON 缺少 items 数组");

  const items: PurchaseListItem[] = [];
  for (const row of arr) {
    if (!row || typeof row !== "object") continue;
    const item = normalizeItem(row as Record<string, unknown>);
    if (item) items.push(item);
  }
  if (!items.length) throw new Error("未解析到有效商品行");
  return { docType: "purchase_list", items };
}

export function emptyPurchaseListResult(): PurchaseListParseResult {
  return { docType: "purchase_list", items: [] };
}
