"use client";

import { useEffect, useMemo, useState } from "react";
import "./sales-size-picker.css";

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
  variant?: "pc" | "h5";
  onClose: () => void;
  onConfirm: (selections: { item: SizePickerItem; quantity: number }[]) => void;
};

export function SalesSizePickerModal({ open, storeId, productCode, variant = "pc", onClose, onConfirm }: Props) {
  const [items, setItems] = useState<SizePickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedColor, setSelectedColor] = useState("");
  const [selectedSize, setSelectedSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !storeId || !productCode) return;
    setLoading(true);
    setSelectedColor("");
    setSelectedSize("");
    setQuantity(1);
    void fetch(
      `/api/inventory/search?storeId=${encodeURIComponent(storeId)}&productCode=${encodeURIComponent(productCode)}&inStock=0`,
      { credentials: "include" },
    )
      .then((r) => r.json())
      .then((j: { ok?: boolean; items?: SizePickerItem[] }) => {
        const list = (j.items ?? []).filter((x) => x.current_stock > 0);
        setItems(list);
        const firstColor = list[0]?.color ?? "";
        setSelectedColor(firstColor);
        const firstSize = list.find((x) => x.color === firstColor)?.size ?? "";
        setSelectedSize(firstSize);
      })
      .finally(() => setLoading(false));

    void fetch(
      `/api/product-images?storeId=${encodeURIComponent(storeId)}&productCode=${encodeURIComponent(productCode)}`,
      { credentials: "include" },
    )
      .then((r) => r.json())
      .then((j: { images?: { image_url?: string }[] }) => {
        setThumbUrl(j.images?.[0]?.image_url ?? null);
      })
      .catch(() => setThumbUrl(null));
  }, [open, storeId, productCode]);

  const colors = useMemo(() => [...new Set(items.map((i) => i.color).filter(Boolean))], [items]);

  const sizesForColor = useMemo(
    () => items.filter((i) => i.color === selectedColor),
    [items, selectedColor],
  );

  const selectedItem = useMemo(
    () => items.find((i) => i.color === selectedColor && i.size === selectedSize) ?? null,
    [items, selectedColor, selectedSize],
  );

  useEffect(() => {
    if (!selectedColor || sizesForColor.length === 0) return;
    if (!sizesForColor.some((i) => i.size === selectedSize)) {
      setSelectedSize(sizesForColor[0].size);
    }
  }, [selectedColor, selectedSize, sizesForColor]);

  useEffect(() => {
    if (!selectedItem) return;
    setQuantity((q) => Math.min(Math.max(1, q), selectedItem.current_stock));
  }, [selectedItem]);

  if (!open) return null;

  const styleName = items[0]?.style ?? productCode;
  const memberPrice =
    selectedItem?.member_sale_price != null && selectedItem.member_sale_price > 0
      ? selectedItem.member_sale_price
      : selectedItem?.sale_price ?? 0;

  function handleConfirm() {
    if (!selectedItem || quantity < 1) return;
    onConfirm([{ item: selectedItem, quantity }]);
    onClose();
  }

  return (
    <div className={`sales-picker-overlay ${variant === "h5" ? "sales-picker-overlay--h5" : ""}`} onClick={onClose} role="presentation">
      <div className={`sales-picker ${variant === "h5" ? "sales-picker--h5" : ""}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="sales-picker__head">
          <div className="flex gap-3 min-w-0">
            <div className="sales-picker__thumb">
              {thumbUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl} alt="" />
              ) : (
                styleName.slice(0, 2)
              )}
            </div>
            <div className="min-w-0">
              <h3 className="sales-picker__title">{styleName}</h3>
              <p className="sales-picker__code">款号: {productCode}</p>
            </div>
          </div>
          <button type="button" className="sales-picker__close" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </div>

        {loading ? (
          <p className="sales-picker__loading">加载规格…</p>
        ) : items.length === 0 ? (
          <p className="sales-picker__empty">该商品暂无库存</p>
        ) : (
          <>
            <div className="sales-picker__section">
              <p className="sales-picker__label">颜色</p>
              <div className="sales-picker__pills">
                {colors.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`sales-picker__pill ${selectedColor === c ? "sales-picker__pill--active" : ""}`}
                    onClick={() => setSelectedColor(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="sales-picker__section">
              <p className="sales-picker__label">尺码 / 库存</p>
              <div className="sales-picker__pills">
                {sizesForColor.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    className={`sales-picker__pill sales-picker__pill--size ${selectedSize === it.size ? "sales-picker__pill--active" : ""}`}
                    onClick={() => setSelectedSize(it.size)}
                  >
                    {it.size} {it.current_stock}
                  </button>
                ))}
              </div>
            </div>

            {selectedItem ? (
              <>
                <div className="sales-picker__stats">
                  <div className="sales-picker__stat">
                    <span className="sales-picker__stat-label">零售价</span>
                    <span className="sales-picker__stat-value">¥{Number(selectedItem.sale_price).toFixed(2)}</span>
                  </div>
                  <div className="sales-picker__stat">
                    <span className="sales-picker__stat-label">会员价</span>
                    <span className="sales-picker__stat-value sales-picker__stat-value--accent">
                      ¥{Number(memberPrice).toFixed(2)}
                    </span>
                  </div>
                  <div className="sales-picker__stat">
                    <span className="sales-picker__stat-label">库存</span>
                    <span className="sales-picker__stat-value">{selectedItem.current_stock}件</span>
                  </div>
                </div>

                <div className="sales-picker__qty-row">
                  <span className="sales-picker__label" style={{ margin: 0 }}>
                    数量
                  </span>
                  <div className="sales-picker__stepper">
                    <button
                      type="button"
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={selectedItem.current_stock}
                      value={quantity}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(selectedItem.current_stock, Number(e.target.value) || 1));
                        setQuantity(v);
                      }}
                    />
                    <button
                      type="button"
                      disabled={quantity >= selectedItem.current_stock}
                      onClick={() => setQuantity((q) => Math.min(selectedItem.current_stock, q + 1))}
                    >
                      +
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </>
        )}

        <div className="sales-picker__actions">
          {variant !== "h5" ? (
            <button type="button" className="sales-picker__btn-cancel" onClick={onClose}>
              取消
            </button>
          ) : null}
          <button
            type="button"
            className={`sales-picker__btn-primary ${variant === "h5" ? "sales-picker__btn-primary--full" : ""}`}
            onClick={handleConfirm}
            disabled={loading || !selectedItem || quantity < 1}
          >
            {variant === "h5" ? "确定" : "加入开单"}
          </button>
        </div>
      </div>
    </div>
  );
}
