import type { InboundFieldDictItem } from "@/lib/inbound-field-dict";
import { normalizeSizeToken } from "@/lib/inbound-merge";
import { mergeDraftLines } from "@/lib/inbound-merge";
import { emptySizeQty, newInboundLine, type InboundLineDraft, type SizeKey } from "@/lib/inbound-types";
import { matchProductTypeId } from "@/lib/ocr-tag/apply-ocr-tag-to-line";
import type { PurchaseListItem } from "./types";

const DEFAULT_SIZE: SizeKey = "100";

function resolveSizeKey(size: string, quantity: number): SizeKey {
  const normalized = normalizeSizeToken(size);
  if (normalized) return normalized;
  // 无尺码：数量写入 100 码列（童装默认码段）
  void quantity;
  return DEFAULT_SIZE;
}

function mergeKey(item: PurchaseListItem): string {
  return [item.sku.trim(), item.name.trim()].filter(Boolean).join("|") || item.name.trim();
}

/** 将采购清单条目转为入库草稿行（同款合并尺码列） */
export function buildInboundLinesFromPurchaseItems(
  items: PurchaseListItem[],
  productTypes: { id: string; name: string }[],
  defaultTypeId: string,
  dictConfig?: InboundFieldDictItem[]
): InboundLineDraft[] {
  const grouped = new Map<string, { item: PurchaseListItem; sizeQty: InboundLineDraft["sizeQty"] }>();

  for (const item of items) {
    const key = mergeKey(item);
    if (!key) continue;
    const sizeKey = resolveSizeKey(item.size, item.quantity);
    const existing = grouped.get(key);
    if (!existing) {
      const sizeQty = emptySizeQty();
      sizeQty[sizeKey] = item.quantity;
      grouped.set(key, { item, sizeQty });
      continue;
    }
    existing.sizeQty[sizeKey] += item.quantity;
    if (!existing.item.costPrice && item.costPrice > 0) existing.item.costPrice = item.costPrice;
    if (!existing.item.sku && item.sku) existing.item.sku = item.sku;
  }

  const lines: InboundLineDraft[] = [];
  for (const { item, sizeQty } of grouped.values()) {
    const name = item.name.trim();
    const line = newInboundLine(defaultTypeId, undefined, {
      sku: item.sku.trim(),
      name,
      style: name,
      category: dictConfig?.find((c) => c.field_key === "category") ? "服饰" : "",
    });
    line.productCode = item.sku.trim();
    line.productName = name;
    line.style = name;
    line.sizeQty = sizeQty;
    line.costPrice = item.costPrice;
    line.salePrice = 0;
    line.memberSalePrice = 0;
    line.productTypeId = matchProductTypeId(productTypes, "服饰", defaultTypeId);
    lines.push(line);
  }

  return mergeDraftLines(lines);
}
