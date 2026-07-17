"use client";

import { ProductThumb } from "@/components/sales/ProductThumb";
import { H5StoreDropdown } from "@/components/sales/h5/H5StoreDropdown";
import { H5CameraOverlay } from "@/components/h5/H5CameraOverlay";
import type { H5CameraMode } from "@/hooks/useH5CameraScanner";
import type { SearchProductGroup } from "@/lib/product-code-aggregate";
import type { RefObject } from "react";
import "./sales-page-h5.css";

export type SalesH5Line = {
  rowId: string;
  inventory_item_id: string;
  product_code: string;
  style: string;
  color: string;
  size: string;
  stock: number;
  quantity: number;
  unit_price: number;
};

type CameraProps = {
  open: boolean;
  mode: H5CameraMode;
  videoRef: RefObject<HTMLVideoElement | null>;
  albumPreview: string | null;
  capturedPreview: string | null;
  onClose: () => void;
  onSwitchMode: (mode: H5CameraMode) => void;
  onCapture: () => void;
  onConfirmCapture: () => void;
  onDiscardCapture: () => void;
  onAlbumPick: (file: File) => void;
};

type Props = {
  storeId: string | null;
  searchInput: string;
  onSearchInputChange: (v: string) => void;
  searchMode: boolean;
  onExitSearch: () => void;
  groupedSearchResults: SearchProductGroup[];
  lines: SalesH5Line[];
  totalQty: number;
  actualPaidTotal: number;
  loading: boolean;
  heldDraftQty: number;
  hasHeldDraft: boolean;
  camera: CameraProps;
  onOpenScan: () => void;
  onOpenSizePicker: (productCode: string) => void;
  onSearchResultQtyChange: (productCode: string, delta: number) => void;
  getProductQtyInCart: (productCode: string) => number;
  onLineQtyChange: (rowId: string, qty: number) => void;
  onClearCart: () => void;
  onHangOrder: () => void;
  onTakeDraft: () => void;
  onCheckout: () => void;
};

function formatVariant(line: SalesH5Line) {
  return `${line.color} · ${line.size}`;
}

export function SalesPageH5({
  storeId,
  searchInput,
  onSearchInputChange,
  searchMode,
  onExitSearch,
  groupedSearchResults,
  lines,
  totalQty,
  actualPaidTotal,
  loading,
  heldDraftQty,
  hasHeldDraft,
  camera,
  onOpenScan,
  onOpenSizePicker,
  onSearchResultQtyChange,
  getProductQtyInCart,
  onLineQtyChange,
  onClearCart,
  onHangOrder,
  onTakeDraft,
  onCheckout,
}: Props) {
  const showSearchResults = searchMode && searchInput.trim().length >= 2;
  const showCart = !showSearchResults && lines.length > 0;
  const showEmpty = !showSearchResults && lines.length === 0;

  return (
    <div className={`sales-h5 md:hidden${lines.length > 0 ? " sales-h5--has-checkout" : ""}`}>
      <H5CameraOverlay {...camera} />

      {!searchMode ? (
        <header className="sales-h5__header">
          <H5StoreDropdown />
        </header>
      ) : null}

      <div className="sales-h5__search-row">
        {searchMode ? (
          <button type="button" className="sales-h5__search-back" onClick={onExitSearch} aria-label="返回">
            ×
          </button>
        ) : null}
        <div className="sales-h5__search-wrap">
          <input
            className="sales-h5__search h5-field"
            value={searchInput}
            onChange={(e) => onSearchInputChange(e.target.value)}
            placeholder="请输入商品名称，条码，货号搜索"
            autoComplete="off"
          />
          <button type="button" className="sales-h5__search-camera" onClick={onOpenScan} aria-label="扫一扫">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/h5-mine/icon-camera.png" alt="" />
          </button>
        </div>
      </div>

      {showEmpty && hasHeldDraft ? (
        <div className="sales-h5__cart-bar">
          <span className="sales-h5__cart-bar-label">当前购物车</span>
          <button type="button" className="sales-h5__cart-bar-action" onClick={onTakeDraft}>
            取单{heldDraftQty > 0 ? `(${heldDraftQty}件)` : ""}
          </button>
        </div>
      ) : null}

      <div className="sales-h5__body">
        {showSearchResults ? (
          <>
            <div className="sales-h5__section-head">
              <h2 className="sales-h5__section-title">搜索结果</h2>
            </div>
            <ul className="sales-h5__list">
              {groupedSearchResults.map((g) => {
                const qty = getProductQtyInCart(g.productCode);
                return (
                  <li key={g.productCode || g.style}>
                    <div
                      className="sales-h5__card"
                      onClick={() => onOpenSizePicker(g.productCode)}
                      onKeyDown={(e) => e.key === "Enter" && onOpenSizePicker(g.productCode)}
                      role="button"
                      tabIndex={0}
                    >
                      <div className="sales-h5__thumb">
                        <ProductThumb title={g.style} storeId={storeId} productCode={g.productCode} brandPlaceholder />
                      </div>
                      <div className="sales-h5__card-body">
                        <p className="sales-h5__card-title">{g.style}</p>
                        <p className="sales-h5__card-meta">商品编号:{g.productCode}</p>
                        <p className="sales-h5__card-price">¥{g.samplePrice.toFixed(0)}</p>
                      </div>
                      <div
                        className="sales-h5__stepper"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                        role="presentation"
                      >
                        <button
                          type="button"
                          disabled={qty <= 0}
                          onClick={() => onSearchResultQtyChange(g.productCode, -1)}
                        >
                          −
                        </button>
                        <span>{qty > 0 ? qty : 1}</span>
                        <button type="button" onClick={() => onSearchResultQtyChange(g.productCode, 1)}>
                          +
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : null}

        {showCart ? (
        <>
          <div className="sales-h5__section-head">
            <h2 className="sales-h5__section-title">当前购物车（{totalQty}件）</h2>
            <div className="flex items-center gap-3">
              {hasHeldDraft ? (
                <button type="button" className="sales-h5__section-action" onClick={onTakeDraft}>
                  取单{heldDraftQty > 0 ? `(${heldDraftQty}件)` : ""}
                </button>
              ) : null}
              <button type="button" className="sales-h5__section-action" onClick={onHangOrder}>
                挂单
              </button>
              <button type="button" className="sales-h5__section-action" onClick={onClearCart}>
                清空
              </button>
            </div>
          </div>
          <ul className="sales-h5__list">
            {lines.map((line) => (
              <li key={line.rowId}>
                <div
                  className="sales-h5__card"
                  onClick={() => onOpenSizePicker(line.product_code)}
                  onKeyDown={(e) => e.key === "Enter" && onOpenSizePicker(line.product_code)}
                  role="button"
                  tabIndex={0}
                >
                  <div className="sales-h5__thumb">
                    <ProductThumb
                      title={line.style}
                      subtitle={formatVariant(line)}
                      storeId={storeId}
                      productCode={line.product_code}
                      brandPlaceholder
                    />
                  </div>
                  <div className="sales-h5__card-body">
                    <p className="sales-h5__card-title">{line.style}</p>
                    <p className="sales-h5__card-variant">{formatVariant(line)} ›</p>
                    <p className="sales-h5__card-price">¥{line.unit_price.toFixed(0)}</p>
                  </div>
                  <div
                    className="sales-h5__stepper"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    role="presentation"
                  >
                    <button
                      type="button"
                      disabled={line.quantity <= 1}
                      onClick={() => onLineQtyChange(line.rowId, line.quantity - 1)}
                    >
                      −
                    </button>
                    <span>{line.quantity}</span>
                    <button
                      type="button"
                      disabled={line.quantity >= line.stock}
                      onClick={() => onLineQtyChange(line.rowId, line.quantity + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}

        {showEmpty ? (
          <div className="sales-h5__empty">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/h5-order/error-block-image.png" alt="" />
            <p>请扫码添商品</p>
          </div>
        ) : null}
      </div>

      {lines.length > 0 ? (
        <div className="sales-h5__checkout">
          <div className="sales-h5__checkout-summary">
            <span className="text-xs text-gray-500">实收</span>
            <strong>¥{actualPaidTotal.toFixed(2)}</strong>
            <span className="text-xs text-gray-500">共 {totalQty} 件</span>
          </div>
          <button type="button" className="sales-h5__checkout-btn" disabled={loading} onClick={onCheckout}>
            {loading ? "提交中…" : "确认收款"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
