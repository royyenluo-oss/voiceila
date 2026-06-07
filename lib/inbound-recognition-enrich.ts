import { syncLineLegacyFromDict } from "@/lib/inbound-field-dict";
import type { InboundCodeDonor } from "@/lib/inbound-code-donors";
import { inboundNameLookupKey } from "@/lib/inbound-code-donors";
import type { InboundLineDraft } from "@/lib/inbound-types";

export const INBOUND_SAME_NAME_MERGE_HINT =
  "识别到相同的商品名称，已经自动带入条码和商品编号，如果不是相同产品请手动修改条码和编号。";

export type InboundRecognitionEnrichResult = {
  lines: InboundLineDraft[];
  sameNameFilledCount: number;
  costPriceFilledCount: number;
};

function normKey(s: string): string {
  return inboundNameLookupKey(s);
}

function cloneLine(line: InboundLineDraft): InboundLineDraft {
  return {
    ...line,
    dictFields: { ...line.dictFields },
    sizeQty: { ...line.sizeQty },
    letterSizeQty: { ...(line.letterSizeQty ?? { XS: 0, S: 0, M: 0, L: 0, XL: 0, XXL: 0, "3XL": 0, 均码: 0 }) },
    sizeMode: line.sizeMode ?? "numeric",
    barcodes: [...line.barcodes],
    pendingImages: [...line.pendingImages],
  };
}

function readBarcode(line: InboundLineDraft): string {
  return (line.barcode || line.dictFields.barcode || "").trim();
}

function readSku(line: InboundLineDraft): string {
  return (line.productCode || line.dictFields.sku || "").trim();
}

function readName(line: InboundLineDraft): string {
  return (line.productName || line.dictFields.name || line.style || "").trim();
}

function hasCostPrice(line: InboundLineDraft): boolean {
  const fromField = Number(String(line.dictFields.cost_price ?? "").replace(/,/g, ""));
  return line.costPrice > 0 || (Number.isFinite(fromField) && fromField > 0);
}

function readCostPrice(line: InboundLineDraft): number {
  if (line.costPrice > 0) return line.costPrice;
  const fromField = Number(String(line.dictFields.cost_price ?? "").replace(/,/g, ""));
  return Number.isFinite(fromField) && fromField > 0 ? fromField : 0;
}

function applyCostFromDonor(target: InboundLineDraft, donor: InboundLineDraft): boolean {
  if (hasCostPrice(target)) return false;
  const cost = readCostPrice(donor);
  if (cost <= 0) return false;
  target.costPrice = cost;
  target.dictFields.cost_price = donor.dictFields.cost_price?.trim() || String(cost);
  return true;
}

function applyCodesFromExternalDonor(line: InboundLineDraft, donor: InboundCodeDonor): boolean {
  let filled = false;
  if (!readSku(line) && donor.productCode) {
    line.productCode = donor.productCode;
    line.dictFields.sku = donor.productCode;
    filled = true;
  }
  if (!readBarcode(line) && donor.barcode) {
    line.barcode = donor.barcode;
    line.dictFields.barcode = donor.barcode;
    filled = true;
  }
  if (!hasCostPrice(line) && donor.costPrice > 0) {
    line.costPrice = donor.costPrice;
    targetCostField(line, donor.costPrice);
  }
  return filled;
}

function applyCodesFromLineDonor(line: InboundLineDraft, donor: InboundLineDraft): boolean {
  let filled = false;
  const donorSku = readSku(donor);
  const donorBc = readBarcode(donor);
  if (!readSku(line) && donorSku) {
    line.productCode = donorSku;
    line.dictFields.sku = donorSku;
    filled = true;
  }
  if (!readBarcode(line) && donorBc) {
    line.barcode = donorBc;
    line.dictFields.barcode = donorBc;
    filled = true;
  }
  return filled;
}

function targetCostField(line: InboundLineDraft, cost: number): void {
  line.dictFields.cost_price = String(cost);
}

function registerLookups(
  line: InboundLineDraft,
  byBarcode: Map<string, InboundLineDraft>,
  bySku: Map<string, InboundLineDraft>,
  byName: Map<string, InboundLineDraft>
): void {
  const bc = normKey(readBarcode(line));
  const sku = normKey(readSku(line));
  const name = normKey(readName(line));
  if (bc) byBarcode.set(bc, line);
  if (sku) bySku.set(sku, line);
  if (name) byName.set(name, line);
}

/** 新识别行参照已有行/库存：同条码/编号带成本价；同名称带条码与商品编号 */
export function enrichIncomingLines(
  existing: InboundLineDraft[],
  incoming: InboundLineDraft[],
  storeDonors?: Map<string, InboundCodeDonor>
): InboundRecognitionEnrichResult {
  const byBarcode = new Map<string, InboundLineDraft>();
  const bySku = new Map<string, InboundLineDraft>();
  const byName = new Map<string, InboundLineDraft>();

  for (const line of existing) {
    registerLookups(line, byBarcode, bySku, byName);
  }

  let sameNameFilledCount = 0;
  let costPriceFilledCount = 0;
  const lines: InboundLineDraft[] = [];

  for (const raw of incoming) {
    const line = cloneLine(raw);

    const bc = normKey(readBarcode(line));
    const sku = normKey(readSku(line));
    const costDonor =
      (bc && byBarcode.get(bc)) || (sku && bySku.get(sku)) || undefined;
    if (costDonor && applyCostFromDonor(line, costDonor)) {
      costPriceFilledCount += 1;
    }

    const name = normKey(readName(line));
    if (name) {
      const nameDonor = byName.get(name);
      if (nameDonor && applyCodesFromLineDonor(line, nameDonor)) {
        sameNameFilledCount += 1;
      } else if (!readSku(line) || !readBarcode(line)) {
        const ext = storeDonors?.get(name);
        if (ext && applyCodesFromExternalDonor(line, ext)) {
          sameNameFilledCount += 1;
          if (!hasCostPrice(line) && ext.costPrice > 0) costPriceFilledCount += 1;
        }
      }
    }

    syncLineLegacyFromDict(line);
    registerLookups(line, byBarcode, bySku, byName);
    lines.push(line);
  }

  return { lines, sameNameFilledCount, costPriceFilledCount };
}

/** 按顺序整表再跑一遍（须在 AI 补编号之前） */
export function enrichAllLinesInOrder(
  lines: InboundLineDraft[],
  storeDonors?: Map<string, InboundCodeDonor>
): InboundRecognitionEnrichResult {
  if (lines.length === 0) return { lines: [], sameNameFilledCount: 0, costPriceFilledCount: 0 };

  const result: InboundLineDraft[] = [];
  let sameNameFilledCount = 0;
  let costPriceFilledCount = 0;

  for (const raw of lines) {
    const enriched = enrichIncomingLines(result, [raw], storeDonors);
    sameNameFilledCount += enriched.sameNameFilledCount;
    costPriceFilledCount += enriched.costPriceFilledCount;
    result.push(...enriched.lines);
  }

  return { lines: result, sameNameFilledCount, costPriceFilledCount };
}

export { readName, readSku, readBarcode, normKey as normInboundLineName };
