/** 解析「套装1件」「红色连衣裙 2」等开单口述 */
export function parseSalesUtterance(text: string): { query: string; qty: number } {
  const raw = text.trim();
  if (!raw) return { query: "", qty: 1 };

  let qty = 1;
  let query = raw;

  const m1 = raw.match(/^(.+?)\s*[x×*]\s*(\d{1,4})\s*$/i);
  const m2 = raw.match(/^(.+?)\s+(\d{1,4})\s*(件|个|条|双|套)?\s*$/);
  const m3 = raw.match(/^(.+?)(\d{1,4})\s*(件|个|条|双|套)\s*$/);

  if (m1) {
    query = m1[1]!.trim();
    qty = Math.max(1, Number(m1[2]) || 1);
  } else if (m3) {
    query = m3[1]!.trim();
    qty = Math.max(1, Number(m3[2]) || 1);
  } else if (m2) {
    query = m2[1]!.trim();
    qty = Math.max(1, Number(m2[2]) || 1);
  }

  query = query.replace(/^(帮我|给我|开|买|要)+/, "").trim() || raw;
  return { query, qty };
}

export type SalesInventoryHit = {
  id: string;
  product_code: string;
  style: string;
  color: string;
  size: string;
  current_stock: number;
  sale_price: number;
};

export type SalesResolveResult =
  | { kind: "empty"; query: string; qty: number }
  | { kind: "single"; item: SalesInventoryHit; qty: number }
  | {
      kind: "multi";
      query: string;
      qty: number;
      items: SalesInventoryHit[];
      /** 给用户的补全提示 */
      hint: string;
    };

/** 根据搜索结果决定直开还是追问补全 */
export function resolveSalesHits(query: string, qty: number, items: SalesInventoryHit[]): SalesResolveResult {
  const list = items.filter((i) => Number(i.current_stock) > 0);
  if (list.length === 0) return { kind: "empty", query, qty };

  const codes = new Set(list.map((i) => i.product_code));
  if (list.length === 1) {
    return { kind: "single", item: list[0]!, qty };
  }

  if (codes.size === 1) {
    const styles = [...new Set(list.map((i) => `${i.color}/${i.size}`))];
    return {
      kind: "multi",
      query,
      qty,
      items: list.slice(0, 12),
      hint: `找到同一货号「${list[0]!.style || list[0]!.product_code}」共 ${list.length} 个规格。请回复颜色和尺码，例如「${styles[0] ?? "黑/M"}」，或直接点下方选项。`,
    };
  }

  const names = [...new Set(list.map((i) => i.style || i.product_code))].slice(0, 5);
  return {
    kind: "multi",
    query,
    qty,
    items: list.slice(0, 12),
    hint: `找到 ${codes.size} 款相关商品（如 ${names.join("、")}）。请回复更完整的货号/款名，或点选下方规格；若知道颜色尺码可一起说，例如「套装 黑 M」。`,
  };
}

/** 在多结果里用用户补充话术收窄（颜色/尺码/货号） */
export function narrowSalesHits(items: SalesInventoryHit[], detail: string): SalesInventoryHit[] {
  const t = detail.trim().toLowerCase();
  if (!t) return items;
  const parts = t.split(/[\s,/，、]+/).filter(Boolean);
  return items.filter((i) => {
    const blob = `${i.product_code} ${i.style} ${i.color} ${i.size}`.toLowerCase();
    return parts.every((p) => blob.includes(p.toLowerCase()));
  });
}
