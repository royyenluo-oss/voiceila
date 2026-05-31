"use client";

import { ProductImageViewer } from "@/components/product/ProductImageViewer";

type Props = {
  title: string;
  subtitle?: string;
  storeId?: string | null;
  productCode?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
};

/** 销售/库存列表缩略图（兼容旧 API，内部走 ProductImageViewer） */
export function ProductThumb({ title, subtitle, storeId, productCode, size = "sm", className = "" }: Props) {
  const mappedSize = size === "lg" ? "md" : size === "md" ? "md" : "sm";
  return (
    <ProductImageViewer
      storeId={storeId}
      productCode={productCode}
      title={title}
      subtitle={subtitle}
      size={mappedSize}
      className={className}
    />
  );
}
