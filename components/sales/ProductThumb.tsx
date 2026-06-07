"use client";

import { ProductImageViewer } from "@/components/product/ProductImageViewer";

type Props = {
  title: string;
  subtitle?: string;
  storeId?: string | null;
  productCode?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  /** 无图占位使用品牌橙色，而非随机色 */
  brandPlaceholder?: boolean;
};

/** 销售/库存列表缩略图（兼容旧 API，内部走 ProductImageViewer） */
export function ProductThumb({
  title,
  subtitle,
  storeId,
  productCode,
  size = "sm",
  className = "",
  brandPlaceholder = false,
}: Props) {
  const mappedSize = size === "lg" ? "md" : size === "md" ? "md" : "sm";
  return (
    <ProductImageViewer
      storeId={storeId}
      productCode={productCode}
      title={title}
      subtitle={subtitle}
      size={mappedSize}
      className={className}
      brandPlaceholder={brandPlaceholder}
    />
  );
}
