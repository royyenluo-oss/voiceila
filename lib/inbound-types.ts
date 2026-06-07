/** 标准尺码列（童装数字码） */
export const STOCK_SIZES = ["80", "90", "100", "110", "120", "130"] as const;
export type SizeKey = (typeof STOCK_SIZES)[number];

/** 成人/字母尺码列 */
export const LETTER_SIZES = ["XS", "S", "M", "L", "XL", "XXL", "3XL", "均码"] as const;
export type LetterSizeKey = (typeof LETTER_SIZES)[number];

export type InboundSizeMode = "numeric" | "letter";

export type SizeQtyMap = Record<SizeKey, number>;
export type LetterSizeQtyMap = Record<LetterSizeKey, number>;

export type InboundLineDraft = {
  rowId: string;
  dictFields: Record<string, string>;
  productCode: string;
  productName: string;
  style: string;
  color: string;
  barcode: string;
  barcodes: string[];
  /** 待上传/已关联的商品图（本地预览 URL 或已保存 path） */
  pendingImages: { file?: File; previewUrl: string; savedPath?: string; id?: string }[];
  sizeQty: SizeQtyMap;
  /** 数字码 80–130 或 字母码 S/M/L… */
  sizeMode: InboundSizeMode;
  letterSizeQty: LetterSizeQtyMap;
  costPrice: number;
  salePrice: number;
  memberSalePrice: number;
  productTypeId: string;
};

export function emptySizeQty(): SizeQtyMap {
  return { "80": 0, "90": 0, "100": 0, "110": 0, "120": 0, "130": 0 };
}

export function emptyLetterSizeQty(): LetterSizeQtyMap {
  return { XS: 0, S: 0, M: 0, L: 0, XL: 0, XXL: 0, "3XL": 0, 均码: 0 };
}

/** 首行固定 id，避免 SSR 与客户端各执行一次 `randomUUID` 导致 React key 水合不一致 */
export const STABLE_INBOUND_FIRST_ROW_ID = "inbound-draft-line-0";

export function newInboundLine(
  productTypeId = "",
  rowId?: string,
  dictFields?: Record<string, string>
): InboundLineDraft {
  const id =
    rowId ??
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : "inbound-draft-fallback");
  const df = dictFields ?? {};
  return {
    rowId: id,
    dictFields: { ...df },
    productCode: String(df.sku ?? "").trim(),
    productName: String(df.name ?? "").trim(),
    style: String(df.style ?? "").trim(),
    color: String(df.color ?? "").trim() || String(df.color ?? ""),
    barcode: String(df.barcode ?? "").trim(),
    barcodes: [],
    pendingImages: [],
    sizeQty: emptySizeQty(),
    sizeMode: "numeric",
    letterSizeQty: emptyLetterSizeQty(),
    costPrice: 0,
    salePrice: 0,
    memberSalePrice: 0,
    productTypeId,
  };
}
