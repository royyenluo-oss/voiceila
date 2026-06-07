import type { AppDbClient } from "@/lib/app-db/client";

/** 按商品名称（款式/品名）可复用的编号与成本 */
export type InboundCodeDonor = {
  productCode: string;
  barcode: string;
  costPrice: number;
};

function normName(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

/** 「圆领小兔套装 圆领小兔套装」→ 圆领小兔套装；与 OCR/清单名称对齐 */
export function canonicalInboundProductName(raw: string): string {
  const t = raw.trim().replace(/\s+/g, " ");
  if (!t) return "";
  for (let i = 1; i < t.length; i++) {
    if (t[i] !== " ") continue;
    const left = t.slice(0, i).trim();
    const right = t.slice(i + 1).trim();
    if (left && left === right) return left;
  }
  return t;
}

export function inboundNameLookupKey(raw: string): string {
  return normName(canonicalInboundProductName(raw));
}

/** 从门店库存按 style 聚合，取最近入库的一条编号 */
export async function loadInboundCodeDonorsForStore(
  supabase: AppDbClient,
  storeId: string
): Promise<Map<string, InboundCodeDonor>> {
  const map = new Map<string, InboundCodeDonor>();
  if (!storeId) return map;

  const { data, error } = await supabase
    .from("inventory_items")
    .select("product_code, style, barcode, cost_price, last_inbound_at, updated_at")
    .eq("store_id", storeId)
    .order("last_inbound_at", { ascending: false });

  if (error || !data) return map;

  for (const row of data as {
    product_code?: string;
    style?: string;
    barcode?: string | null;
    cost_price?: number | null;
  }[]) {
    const style = String(row.style ?? "").trim();
    const key = inboundNameLookupKey(style);
    if (!key || map.has(key)) continue;
    const productCode = String(row.product_code ?? "").trim();
    if (!productCode) continue;
    map.set(key, {
      productCode,
      barcode: String(row.barcode ?? "").trim(),
      costPrice: Number(row.cost_price ?? 0) || 0,
    });
  }
  return map;
}

export function mergeCodeDonorMaps(
  ...maps: Map<string, InboundCodeDonor>[]
): Map<string, InboundCodeDonor> {
  const out = new Map<string, InboundCodeDonor>();
  for (const m of maps) {
    for (const [k, v] of m) {
      if (!out.has(k)) out.set(k, v);
    }
  }
  return out;
}

/** 当前草稿行 → 名称索引（优先于库存，因本次会话最新） */
export function codeDonorsFromDraftLines(
  lines: { productCode?: string; productName?: string; style?: string; barcode?: string; costPrice?: number; dictFields?: Record<string, string> }[]
): Map<string, InboundCodeDonor> {
  const map = new Map<string, InboundCodeDonor>();
  for (const line of lines) {
    const name = inboundNameLookupKey(
      String(line.productName ?? line.dictFields?.name ?? line.style ?? "").trim()
    );
    const productCode = String(line.productCode ?? line.dictFields?.sku ?? "").trim();
    if (!name || !productCode) continue;
    if (map.has(name)) continue;
    map.set(name, {
      productCode,
      barcode: String(line.barcode ?? line.dictFields?.barcode ?? "").trim(),
      costPrice: Number(line.costPrice ?? 0) || 0,
    });
  }
  return map;
}

export { normName as normInboundProductName };
