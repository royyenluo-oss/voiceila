import { parsePurchaseListFromOcrText } from "./parse-rules";
import type { PurchaseListItem } from "./types";

const STOCK_SIZES = new Set(["80", "90", "100", "110", "120", "130"]);

/** 从 OCR 全文提取底部补货/备注行（LLM 常漏掉或误合并） */
export function extractSupplementsFromOcr(ocrText: string, productNames: string[]): PurchaseListItem[] {
  const items: PurchaseListItem[] = [];
  const blob = ocrText.replace(/\s+/g, " ");

  for (const name of productNames) {
    if (!name || name.length < 2) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    // 备注：圆领小兔套装90，补…1套 / 补给…1套 / 90码 补 1
    const patterns = [
      new RegExp(`${escaped}\\s*(\\d{2,3})\\s*码?[，,、\\s]+[^\\d]{0,8}(\\d+)\\s*[套件]`, "i"),
      new RegExp(`${escaped}\\s*(\\d{2,3})[，,、\\s]+补[^\\d]{0,12}(\\d+)\\s*[套件]`, "i"),
      new RegExp(`补[^\\d]{0,6}${escaped}[^\\d]{0,6}(\\d{2,3})\\s*码?[^\\d]{0,8}(\\d+)\\s*[套件]`, "i"),
      new RegExp(`${escaped}(\\d{2,3})[，,、\\s]+补[^\\d]{0,12}(\\d+)\\s*[套件]`, "i"),
    ];

    for (const re of patterns) {
      const m = blob.match(re);
      if (!m) continue;
      const size = m[1];
      const quantity = Math.floor(Number(m[2]));
      if (!STOCK_SIZES.has(size) || quantity <= 0) continue;
      items.push({ sku: "", name, size, quantity, costPrice: 0 });
      break;
    }
  }

  return items;
}

function inferFuzzySupplementFromTail(ocrText: string, items: PurchaseListItem[]): PurchaseListItem | null {
  const tail = ocrText.split(/\r?\n/).slice(-12).join(" ");
  if (!/[补套绸纳]/.test(tail)) return null;

  const main = items.filter((i) => i.costPrice > 0);
  const target = main.find((i) => /套装/.test(i.name) && /[小兔圆]/i.test(tail + i.name)) ?? main[0];
  if (!target) return null;

  const qtyMatch = tail.match(/(\d+)\s*[套件]|补[^0-9]{0,12}(\d+)\s*[套件]/);
  const quantity = qtyMatch ? Math.floor(Number(qtyMatch[1] || qtyMatch[2])) : 1;
  if (quantity <= 0) return null;

  let size = tail.match(/(\d{2,3})\s*码?/)?.[1] ?? "";
  if (size === "20" && /金/.test(tail)) size = "90";
  if (!STOCK_SIZES.has(size)) size = "90";

  return { sku: "", name: target.name, size, quantity, costPrice: 0 };
}

/**
 * 修正 LLM 常见错误：
 * - 主行 100件 被误标为 90码
 * - 补货行漏解析
 */
export function postProcessPurchaseListItems(items: PurchaseListItem[], ocrText: string): PurchaseListItem[] {
  const out: PurchaseListItem[] = items.map((i) => ({ ...i }));

  for (const item of out) {
    const sizeNum = item.size.replace(/码$/i, "");
    // 数量远大于尺码数值时，尺码多半是误识别（如 100件 → size=90）
    if (STOCK_SIZES.has(sizeNum) && item.quantity > Number(sizeNum) && item.quantity >= 10) {
      item.size = "";
    }
    // 数量在 80-130 且与 size 相同，但 OCR 表格行无「码」字 → 视为无尺码
    if (
      STOCK_SIZES.has(sizeNum) &&
      item.quantity === Number(sizeNum) &&
      !new RegExp(`${item.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^\\n]{0,20}${sizeNum}\\s*码`).test(ocrText)
    ) {
      item.size = "";
    }
  }

  const names = [...new Set(out.map((i) => i.name).filter(Boolean))];
  const supplements = extractSupplementsFromOcr(ocrText, names);

  for (const sup of supplements) {
    const dup = out.some(
      (i) => i.name === sup.name && i.size.replace(/码$/i, "") === sup.size && i.quantity === sup.quantity
    );
    if (!dup) out.push(sup);
  }

  // 仅当 LLM 结果为空时，才用规则解析补主行（避免与 LLM 结果合并出多余行）
  if (out.length === 0) {
    const ruleItems = parsePurchaseListFromOcrText(ocrText).filter((i) => !i.size);
    for (const rule of ruleItems) {
      if (/运费|合计/.test(rule.name)) continue;
      out.push(rule);
    }
  }

  // 补货行继承同款成本价
  for (const item of out) {
    if (item.costPrice > 0) continue;
    const sibling = out.find((i) => i.name === item.name && i.costPrice > 0);
    if (sibling) item.costPrice = sibling.costPrice;
  }

  // OCR 底部备注残缺时的模糊补货
  if (!out.some((i) => i.size && i.quantity <= 5)) {
    const fuzzy = inferFuzzySupplementFromTail(ocrText, out);
    if (
      fuzzy &&
      !out.some(
        (i) => i.name === fuzzy.name && i.size.replace(/码$/i, "") === fuzzy.size && i.quantity === fuzzy.quantity
      )
    ) {
      out.push(fuzzy);
    }
  }

  // 过滤 LLM 误识别的「补娃娃/绵绸」等噪声行
  const garbageIdx: number[] = [];
  for (let i = 0; i < out.length; i++) {
    const item = out[i];
    if (item.costPrice > 0) continue;
    const isKnown = names.includes(item.name);
    if ((/^补/.test(item.name) && item.name.length <= 5) || (!isKnown && !item.size && item.name.length <= 4)) {
      garbageIdx.push(i);
    }
  }
  if (garbageIdx.length) {
    const tail = ocrText.slice(Math.max(0, ocrText.length - 300));
    const sizeFromTail = tail.match(/(\d{2,3})\s*码?/);
    const size = sizeFromTail?.[1] ?? "";
    for (const idx of garbageIdx) {
      const qty = out[idx].quantity;
      const target =
        out.find((i) => i.costPrice > 0 && /套装|裙|裤/.test(i.name)) ??
        out.find((i) => i.costPrice > 0);
      if (target && size && STOCK_SIZES.has(size) && qty > 0) {
        out.push({ sku: "", name: target.name, size, quantity: qty, costPrice: 0 });
      }
      out[idx] = null as unknown as PurchaseListItem;
    }
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i] == null) out.splice(i, 1);
    }
  }

  // 主行必须带成本价（补货行除外）
  return out.filter((i) => i.name && i.quantity > 0 && (i.costPrice > 0 || Boolean(i.size)));
}
