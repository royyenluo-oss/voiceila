"use client";

import { ProductImageViewer } from "@/components/product/ProductImageViewer";
import type { ProductCodeGroup } from "@/lib/product-code-aggregate";

export type InventoryMobileRow = {
  id: string;
  store_id: string;
  product_code: string;
  style: string;
  color: string;
  size: string;
  current_stock: number;
  safe_stock: number;
  cost_price: number;
  sale_price: number;
  member_sale_price: number | null;
  product_type_id: string | null;
  updated_at: string | null;
  last_inbound_at: string | null;
  last_sale_at: string | null;
  barcode?: string;
};

type Props = {
  storeId: string;
  groups: ProductCodeGroup<InventoryMobileRow>[];
  expandedCodes: Set<string>;
  loading: boolean;
  onToggleExpand: (key: string) => void;
  onAdjust: (row: InventoryMobileRow) => void;
  onFlow: (row: InventoryMobileRow) => void;
};

export function InventoryMobileList({
  storeId,
  groups,
  expandedCodes,
  loading,
  onToggleExpand,
  onAdjust,
  onFlow,
}: Props) {
  if (loading) {
    return <p className="px-3 py-6 text-center text-sm text-gray-500">加载中…</p>;
  }
  if (groups.length === 0) {
    return <p className="px-3 py-6 text-center text-sm text-gray-500">暂无库存数据</p>;
  }

  return (
    <div className="merchant-mobile-list px-3 pb-2">
      {groups.map((g) => {
        const expanded = expandedCodes.has(g.key);
        const sample = g.variants[0];
        return (
          <article key={g.key} className="merchant-mobile-card">
            <div className="merchant-mobile-card__head">
              <ProductImageViewer storeId={storeId} productCode={g.productCode} title={g.style} />
              <div className="min-w-0 flex-1">
                <p className="merchant-mobile-card__title truncate">{g.style}</p>
                <p className="merchant-mobile-card__meta font-mono">{g.productCode || "—"}</p>
              </div>
              <span className="shrink-0 text-sm font-bold text-[#ff6b00]">库存 {g.totalStock}</span>
            </div>
            {sample ? (
              <div className="merchant-mobile-card__row text-xs text-gray-600">
                <span>
                  售价 ¥{Number(sample.sale_price).toFixed(2)}
                  {sample.member_sale_price != null && Number(sample.member_sale_price) > 0
                    ? ` · 会员 ¥${Number(sample.member_sale_price).toFixed(2)}`
                    : ""}
                </span>
                <span>{g.variants.length} 个规格</span>
              </div>
            ) : null}
            <div className="merchant-mobile-card__actions">
              <button type="button" onClick={() => onToggleExpand(g.key)} className="merchant-btn-ghost">
                {expanded ? "收起" : "规格"}
              </button>
            </div>
            {expanded
              ? g.variants.map((v) => {
                  const low = v.current_stock < v.safe_stock;
                  return (
                    <div
                      key={v.id}
                      className={`mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2 py-2 text-xs ${low ? "border-red-200 bg-red-50" : "border-gray-100 bg-gray-50/80"}`}
                    >
                      <span className="min-w-0 flex-1">
                        {v.color}/{v.size} · 库存 <strong>{v.current_stock}</strong>
                      </span>
                      <div className="flex gap-1">
                        <button type="button" onClick={() => onAdjust(v)} className="merchant-btn-ghost px-2 py-1 text-xs">
                          调整
                        </button>
                        <button type="button" onClick={() => onFlow(v)} className="merchant-btn-ghost px-2 py-1 text-xs">
                          流水
                        </button>
                      </div>
                    </div>
                  );
                })
              : null}
          </article>
        );
      })}
    </div>
  );
}
