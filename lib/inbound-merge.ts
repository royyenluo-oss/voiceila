import type { OcrInboundItem } from "@/lib/inbound-ocr";
import {
  LETTER_SIZES,
  STOCK_SIZES,
  emptyLetterSizeQty,
  emptySizeQty,
  newInboundLine,
  type InboundLineDraft,
  type SizeKey,
} from "@/lib/inbound-types";

function norm(s: string) {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

/** 将吊牌/OCR 中的尺码归一到标准列 */
export function normalizeSizeToken(raw: string): SizeKey | null {
  const t = String(raw ?? "")
    .trim()
    .replace(/码$/i, "")
    .replace(/\s/g, "");
  if (!t) return null;
  const digits = t.replace(/\D/g, "");
  if (STOCK_SIZES.includes(digits as SizeKey)) return digits as SizeKey;
  if (STOCK_SIZES.includes(t as SizeKey)) return t as SizeKey;
  return null;
}

export function ocrItemToLine(item: OcrInboundItem, productTypeId: string): InboundLineDraft {
  const line = newInboundLine(productTypeId);
  line.dictFields = { sku: item.productCode.trim(), name: "", style: item.style.trim(), color: (item.color || "").trim(), category: "" };
  line.productCode = item.productCode.trim();
  line.style = item.style.trim();
  line.productName = "";
  line.color = (item.color || "").trim() || "未填";
  const sz = normalizeSizeToken(item.size) || "100";
  line.sizeQty[sz] = Math.max(0, Math.floor(item.quantity > 0 ? item.quantity : 1));
  line.costPrice = item.costPrice >= 0 ? item.costPrice : 0;
  line.salePrice = 0;
  line.memberSalePrice = 0;
  return line;
}

function mergeKey(line: InboundLineDraft) {
  return [norm(line.productCode), norm(line.color), norm(line.style), norm(line.productName), line.productTypeId].join(
    "|"
  );
}

function normStylePart(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

function combineStyleForSave(line: InboundLineDraft): string {
  const name = (line.productName || line.dictFields?.name || "").trim();
  const style = (line.style || line.dictFields?.style || "").trim();
  if (!name) return style;
  if (!style || normStylePart(name) === normStylePart(style)) return name;
  return `${name} ${style}`.trim();
}

/** 同一 SKU+颜色+款式+类型 合并，尺码数量相加 */
export function mergeDraftLines(lines: InboundLineDraft[]): InboundLineDraft[] {
  const map = new Map<string, InboundLineDraft>();
  for (const line of lines) {
    const k = mergeKey(line);
    const existing = map.get(k);
    if (!existing) {
      map.set(k, {
        ...line,
        rowId: line.rowId,
        sizeQty: { ...line.sizeQty },
        letterSizeQty: { ...(line.letterSizeQty ?? emptyLetterSizeQty()) },
        sizeMode: line.sizeMode ?? "numeric",
      });
      continue;
    }
    for (const sz of STOCK_SIZES) {
      existing.sizeQty[sz] += line.sizeQty[sz];
    }
    for (const sz of LETTER_SIZES) {
      existing.letterSizeQty[sz] = (existing.letterSizeQty[sz] ?? 0) + (line.letterSizeQty?.[sz] ?? 0);
    }
    if (!existing.costPrice && line.costPrice) existing.costPrice = line.costPrice;
    if (!existing.salePrice && line.salePrice) existing.salePrice = line.salePrice;
    if (!existing.memberSalePrice && line.memberSalePrice) existing.memberSalePrice = line.memberSalePrice;
  }
  return [...map.values()];
}

/** 展开为单尺码行，供入库写库 */
export function flattenLinesForSave(lines: InboundLineDraft[]) {
  const out: {
    rowId: string;
    productCode: string;
    style: string;
    productTypeId: string;
    color: string;
    size: string;
    quantity: number;
    costPrice: number;
    salePrice: number;
    memberSalePrice: number;
  }[] = [];

  for (const line of lines) {
    const styleCombined = combineStyleForSave(line);
    const sizeEntries =
      line.sizeMode === "letter"
        ? LETTER_SIZES.map((sz) => ({ size: sz, qty: line.letterSizeQty?.[sz] ?? 0 }))
        : STOCK_SIZES.map((sz) => ({ size: sz, qty: line.sizeQty[sz] ?? 0 }));

    for (const { size, qty } of sizeEntries) {
      const q = Math.max(0, Math.floor(qty));
      if (q === 0) continue;
      out.push({
        rowId: line.rowId + "-" + size,
        productCode: line.productCode.trim(),
        style: styleCombined,
        productTypeId: line.productTypeId,
        color: line.color.trim() || "未填",
        size,
        quantity: q,
        costPrice: line.costPrice,
        salePrice: line.salePrice,
        memberSalePrice: line.memberSalePrice,
      });
    }
  }
  return out;
}
