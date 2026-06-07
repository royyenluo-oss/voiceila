export type { PurchaseListItem, PurchaseListParseResult } from "./types";
export { isPurchaseListOcrText } from "./detect";
export { PURCHASE_LIST_SYSTEM_PROMPT, buildPurchaseListUserPrompt } from "./prompt";
export { parsePurchaseListFromModelText } from "./parse-json";
export { parsePurchaseListFromOcrText } from "./parse-rules";
export { buildInboundLinesFromPurchaseItems } from "./to-lines";

import { isPurchaseListOcrText } from "./detect";
import { parsePurchaseListFromModelText } from "./parse-json";
import { parsePurchaseListFromOcrText } from "./parse-rules";
import type { PurchaseListItem } from "./types";

import { postProcessPurchaseListItems } from "./post-process";

/** 合并 LLM 与规则解析结果，LLM 优先 */
export function resolvePurchaseListItems(ocrText: string, modelRaw?: string): PurchaseListItem[] {
  let items: PurchaseListItem[] = [];
  if (modelRaw?.trim()) {
    try {
      const parsed = parsePurchaseListFromModelText(modelRaw);
      items = parsed.items;
    } catch {
      /* fallback */
    }
  }
  if (!items.length) {
    items = parsePurchaseListFromOcrText(ocrText);
  }
  return postProcessPurchaseListItems(items, ocrText);
}

export function shouldUsePurchaseListPipeline(ocrText: string): boolean {
  return isPurchaseListOcrText(ocrText);
}
