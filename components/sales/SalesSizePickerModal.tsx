"use client";

import { useEffect, useState } from "react";
import { ProductImageViewer } from "@/components/product/ProductImageViewer";

export type SizePickerItem = {
  id: string;
  product_code: string;
  style: string;
  color: string;
  size: string;
  sale_price: number;
  member_sale_price: number | null;
  current_stock: number;
  barcode?: string;
};

type Props = {
  open: boolean;
  storeId: string;
  productCode: string;
  onClose: () => void;
  onConfirm: (selections: { item: SizePickerItem; quantity: number }[]) => void;
};

export function SalesSizePickerModal({ open, storeId, productCode, onClose, onConfirm }: Props) {
  const [items, setItems] = useState<SizePickerItem[]>([]);
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || !storeId || !productCode) return;
    setLoading(true);
    void fetch(
      `/api/inventory/search?storeId=${encodeURIComponent(storeId)}&productCode=${encodeURIComponent(productCode)}&inStock=0`,
      { credentials: "include" }
    )
      .then((r) => r.json())
      .then((j: { ok?: boolean; items?: SizePickerItem[] }) => {
        const list = (j.items ?? []).filter((x) => x.current_stock > 0);
        setItems(list);
        const init: Record<string, number> = {};
        for (const it of list) init[it.id] = 0;
        setQtyMap(init);
      })
      .finally(() => setLoading(false));
  }, [open, storeId, productCode]);

  if (!open) return null;

  const styleName = items[0]?.style ?? productCode;

  function handleConfirm() {
    const selections = items
      .filter((it) => (qtyMap[it.id] ?? 0) > 0)
      .map((it) => ({ item: it, quantity: qtyMap[it.id] ?? 0 }));
    if (selections.length === 0) return;
    onConfirm(selections);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onClose}>
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <ProductImageViewer storeId={storeId} productCode={productCode} title={styleName} size="md" />
          <div>
            <h3 className="font-semibold text-gray-900">{styleName}</h3>
            <p className="text-sm text-gray-500">货号 {productCode}</p>
            <p className="mt-1 text-xs text-gray-400">选择码段并填写开单数量</p>
          </div>
        </div>
        {loading ? (
          <p className="mt-4 text-sm text-gray-500">加载码段…</p>
        ) : items.length === 0 ? (
          <p className="mt-4 text-sm text-amber-700">该商品暂无库存码段</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {items.map((it) => (
              <li key={it.id} className="flex items-center gap-2 rounded-lg border border-gray-100 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-800">
                    {it.color} / {it.size}
                  </p>
                  <p className="text-xs text-gray-500">
                    库存 {it.current_stock} · ¥{Number(it.sale_price).toFixed(2)}
                    {it.barcode ? ` · 条码 ${it.barcode}` : ""}
                  </p>
                </div>
                <input
                  type="number"
                  min={0}
                  max={it.current_stock}
                  value={qtyMap[it.id] ?? 0}
                  onChange={(e) =>
                    setQtyMap((m) => ({
                      ...m,
                      [it.id]: Math.min(it.current_stock, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                  className="w-16 rounded border px-2 py-1 text-sm"
                />
              </li>
            ))}
          </ul>
        )}
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 rounded-xl border py-2 text-sm">
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={loading || items.length === 0}
            className="flex-1 rounded-xl bg-indigo-600 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            加入开单
          </button>
        </div>
      </div>
    </div>
  );
}
