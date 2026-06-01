import type { InboundFieldDictItem } from "@/lib/inbound-field-dict";
import { parseOptionPool } from "@/lib/inbound-field-dict";
import type { InboundLineDraft, SizeKey } from "@/lib/inbound-types";
import { STOCK_SIZES, emptySizeQty } from "@/lib/inbound-types";
import type { OcrTagJson } from "./tag-json";
import { sanitizeColorField } from "./color-sanitize";

const GRID_NUM_SIZES = new Set<string>(STOCK_SIZES);

function pickPoolValue(pool: string, raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  const opts = parseOptionPool(pool);
  if (opts.includes(v)) return v;
  const hit = opts.find((o) => o.toLowerCase() === v.toLowerCase());
  return hit ?? v;
}

function tokenizeSizes(sizeField: string): string[] {
  if (!sizeField.trim()) return [];
  return sizeField
    .split(/[,，、/|;\s-]+/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 将识别尺码写入 80–130 列；其余尺码与字母码写入备注短语 */
export function buildSizeQtyAndNote(sizeField: string): { sizeQty: InboundLineDraft["sizeQty"]; sizeNote: string } {
  const sizeQty = emptySizeQty();
  const noteParts: string[] = [];
  for (const tok of tokenizeSizes(sizeField)) {
    const digits = tok.replace(/[^\d]/g, "");
    if (digits && GRID_NUM_SIZES.has(digits) && STOCK_SIZES.includes(digits as SizeKey)) {
      const k = digits as SizeKey;
      sizeQty[k] = Math.max(sizeQty[k], 1);
      continue;
    }
    const upper = tok.toUpperCase();
    const letterLike =
      /^(S|M|L|XL|XXL|XXXL|XXXXL|4XL|5XL|F|均码|加大码|特大码)$/i.test(tok) ||
      /^(XS|XXS)$/i.test(upper);
    if (letterLike) {
      noteParts.push(tok);
      continue;
    }
    if (/^\d{2,3}$/.test(tok)) {
      noteParts.push(tok);
      continue;
    }
    if (tok.length <= 6) noteParts.push(tok);
  }
  return { sizeQty, sizeNote: noteParts.join("、") };
}

function parsePriceToNumber(priceRaw: string): number {
  const s = priceRaw.replace(/[^\d.]/g, "");
  if (!s) return 0;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** 在门店「商品类型」列表中按类目文案匹配 type id */
export function matchProductTypeId(
  productTypes: { id: string; name: string }[],
  category: string,
  fallbackId: string
): string {
  const c = category.trim();
  if (!c || productTypes.length === 0) return fallbackId;
  const exact = productTypes.find((t) => t.name === c);
  if (exact) return exact.id;
  let bestId = fallbackId;
  let best = 0;
  for (const t of productTypes) {
    const n = t.name.trim();
    if (!n) continue;
    let score = 0;
    if (c.includes(n) || n.includes(c)) score = Math.min(n.length, c.length);
    if (score > best) {
      best = score;
      bestId = t.id;
    }
  }
  return bestId;
}

/** 根据 OCR+模型结果生成对单行草稿的补丁（不直接改 DB） */
export function buildInboundLinePatchFromOcrTag(
  tag: OcrTagJson,
  productTypes: { id: string; name: string }[],
  defaultTypeId: string,
  dictConfig?: InboundFieldDictItem[]
): Partial<InboundLineDraft> {
  const name = tag.name.trim();
  const category = tag.category.trim() || "服饰百货";
  const styleRaw = tag.name.trim() || category;
  const { sizeQty, sizeNote } = buildSizeQtyAndNote(tag.size);
  const styleParts = [styleRaw, sizeNote ? `尺码:${sizeNote}` : ""].filter(Boolean);
  const style = styleParts.join(" ").trim() || "未命名款式";

  const poolFor = (key: string) => dictConfig?.find((c) => c.field_key === key)?.option_pool ?? "";

  const sizeText = tag.size.trim();
  const saleNum = parsePriceToNumber(tag.price);

  const dictFields: Record<string, string> = {
    sku: pickPoolValue(poolFor("sku"), tag.sku),
    name: pickPoolValue(poolFor("name"), name),
    style: pickPoolValue(poolFor("style"), style),
    color: pickPoolValue(poolFor("color"), sanitizeColorField(tag.color)),
    category: pickPoolValue(poolFor("category"), category),
    barcode: pickPoolValue(poolFor("barcode"), tag.barcode),
    size: pickPoolValue(poolFor("size"), sizeText),
    sale_price: pickPoolValue(poolFor("sale_price"), saleNum > 0 ? String(saleNum) : ""),
  };

  const barcodeRaw = (dictFields.barcode ?? tag.barcode).trim();
  const barcode = barcodeRaw.replace(/\s/g, "");

  const costFromDict = dictFields.cost_price?.trim();
  const saleFromDict = dictFields.sale_price?.trim();
  const memberFromDict = dictFields.member_sale_price?.trim();

  return {
    dictFields,
    productCode: dictFields.sku ?? tag.sku.trim(),
    productName: dictFields.name ?? name,
    style: dictFields.style ?? style,
    color: sanitizeColorField(dictFields.color ?? tag.color.trim()),
    barcode,
    barcodes: barcode ? [barcode] : [],
    sizeQty,
    costPrice: costFromDict ? parsePriceToNumber(costFromDict) : 0,
    salePrice: saleFromDict ? parsePriceToNumber(saleFromDict) : saleNum,
    memberSalePrice: memberFromDict ? parsePriceToNumber(memberFromDict) : 0,
    productTypeId: matchProductTypeId(productTypes, dictFields.category || category, defaultTypeId),
  };
}
