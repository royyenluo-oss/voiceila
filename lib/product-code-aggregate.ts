export type ProductCodeGroup<T extends { product_code: string; style: string; current_stock: number }> = {
  key: string;
  productCode: string;
  style: string;
  totalStock: number;
  variants: T[];
};

export function groupInventoryByProductCode<T extends { product_code: string; style: string; current_stock: number }>(
  rows: T[]
): ProductCodeGroup<T>[] {
  const map = new Map<string, ProductCodeGroup<T>>();
  for (const r of rows) {
    const code = (r.product_code || "").trim() || `__style:${r.style}`;
    let g = map.get(code);
    if (!g) {
      g = { key: code, productCode: r.product_code, style: r.style, totalStock: 0, variants: [] };
      map.set(code, g);
    }
    g.totalStock += Number(r.current_stock) || 0;
    g.variants.push(r);
  }
  return [...map.values()];
}

export type SearchProductGroup = {
  productCode: string;
  style: string;
  totalStock: number;
  variantCount: number;
  samplePrice: number;
};

export function groupSearchResultsByProductCode(
  items: { product_code: string; style: string; current_stock: number; sale_price: number }[]
): SearchProductGroup[] {
  const map = new Map<string, SearchProductGroup>();
  for (const r of items) {
    const code = (r.product_code || "").trim() || r.style;
    let g = map.get(code);
    if (!g) {
      g = {
        productCode: r.product_code,
        style: r.style,
        totalStock: 0,
        variantCount: 0,
        samplePrice: Number(r.sale_price) || 0,
      };
      map.set(code, g);
    }
    g.totalStock += Number(r.current_stock) || 0;
    g.variantCount += 1;
  }
  return [...map.values()];
}

export type OrderLineGroup = {
  productCode: string;
  style: string;
  totalQty: number;
  totalAmount: number;
  lines: {
    id: string;
    color: string;
    size: string;
    quantity: number;
    unit_price: number;
    discount_percent: number;
    line_total: number;
    inventory_item_id: string | null;
  }[];
};

export function groupOrderLinesByProductCode<
  T extends {
    id: string;
    product_code: string;
    style: string;
    color: string;
    size: string;
    quantity: number;
    unit_price: number;
    discount_percent: number;
    line_total: number;
    inventory_item_id: string | null;
  },
>(lines: T[]): OrderLineGroup[] {
  const map = new Map<string, OrderLineGroup & { lines: T[] }>();
  for (const l of lines) {
    const code = (l.product_code || "").trim() || l.style;
    let g = map.get(code);
    if (!g) {
      g = { productCode: l.product_code, style: l.style, totalQty: 0, totalAmount: 0, lines: [] };
      map.set(code, g);
    }
    g.totalQty += l.quantity;
    g.totalAmount += Number(l.line_total);
    g.lines.push(l);
  }
  return [...map.values()];
}
