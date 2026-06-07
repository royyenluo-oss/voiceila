import { syncLineLegacyFromDict } from "@/lib/inbound-field-dict";
import { inboundNameLookupKey } from "@/lib/inbound-code-donors";
import type { InboundLineDraft } from "@/lib/inbound-types";

export const INBOUND_AI_CODE_FILL_KEY = "voiceila_inbound_ai_code_fill";
const AI_SKU_COUNTER_KEY = "voiceila_ai_sku_counter";

export function readAiCodeFillEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const v = localStorage.getItem(INBOUND_AI_CODE_FILL_KEY);
  if (v === null) return true;
  return v !== "0" && v !== "false";
}

export function writeAiCodeFillEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(INBOUND_AI_CODE_FILL_KEY, enabled ? "1" : "0");
}

function readSkuCounter(): number {
  if (typeof window === "undefined") return 0;
  const n = Number(localStorage.getItem(AI_SKU_COUNTER_KEY) ?? "0");
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

function writeSkuCounter(n: number): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(AI_SKU_COUNTER_KEY, String(n));
}

/** AI + 三位序号，如 AI001 */
export function nextAiSku(used: Set<string>): string {
  let n = readSkuCounter();
  for (let i = 0; i < 999; i++) {
    n += 1;
    const sku = `AI${String(n).padStart(3, "0")}`;
    if (!used.has(sku)) {
      writeSkuCounter(n);
      used.add(sku);
      return sku;
    }
  }
  throw new Error("无法生成唯一 AI 商品编号");
}

/** AI + 8 位随机数字，如 AI94857483 */
export function randomAiBarcode(used: Set<string>): string {
  for (let i = 0; i < 200; i++) {
    const digits = String(Math.floor(Math.random() * 100_000_000)).padStart(8, "0");
    const code = `AI${digits}`;
    if (!used.has(code)) {
      used.add(code);
      return code;
    }
  }
  throw new Error("无法生成唯一 AI 条码");
}

export function collectUsedCodes(lines: InboundLineDraft[]): { skus: Set<string>; barcodes: Set<string> } {
  const skus = new Set<string>();
  const barcodes = new Set<string>();
  for (const line of lines) {
    syncLineLegacyFromDict(line);
    const sku = line.productCode.trim() || String(line.dictFields.sku ?? "").trim();
    const bc = line.barcode.trim() || String(line.dictFields.barcode ?? "").trim();
    if (sku) skus.add(sku);
    if (bc) barcodes.add(bc);
    for (const b of line.barcodes ?? []) {
      const t = b.trim();
      if (t) barcodes.add(t);
    }
  }
  return { skus, barcodes };
}

function lineNeedsCodeFill(line: InboundLineDraft): boolean {
  syncLineLegacyFromDict(line);
  const noSku = !line.productCode.trim() && !String(line.dictFields.sku ?? "").trim();
  const noBarcode = !line.barcode.trim() && !String(line.dictFields.barcode ?? "").trim();
  return noSku || noBarcode;
}

function readLineName(line: InboundLineDraft): string {
  return String(line.productName ?? line.dictFields.name ?? line.style ?? "").trim();
}

function readLineSku(line: InboundLineDraft): string {
  return String(line.productCode ?? line.dictFields.sku ?? "").trim();
}

function readLineBarcode(line: InboundLineDraft): string {
  return String(line.barcode ?? line.dictFields.barcode ?? "").trim();
}

/** 同名称已补过编号的行 → 复用，避免重复生成 AI 编号 */
function findSameNameDonor(processed: InboundLineDraft[], line: InboundLineDraft): InboundLineDraft | undefined {
  const name = inboundNameLookupKey(readLineName(line));
  if (!name) return undefined;
  for (const row of processed) {
    if (inboundNameLookupKey(readLineName(row)) !== name) continue;
    if (readLineSku(row) || readLineBarcode(row)) return row;
  }
  return undefined;
}

/** 为缺失 SKU / 条码的行自动补全 */
export function applyAiCodeFillToLines(lines: InboundLineDraft[]): {
  lines: InboundLineDraft[];
  filledRowCount: number;
} {
  const { skus, barcodes } = collectUsedCodes(lines);
  let filledRowCount = 0;
  const next: InboundLineDraft[] = [];

  for (const line of lines) {
    if (!lineNeedsCodeFill(line)) {
      next.push(line);
      continue;
    }

    const copy: InboundLineDraft = {
      ...line,
      dictFields: { ...line.dictFields },
      barcodes: [...(line.barcodes ?? [])],
    };
    syncLineLegacyFromDict(copy);

    const sameNameDonor = findSameNameDonor(next, copy);
    if (sameNameDonor) {
      if (!readLineSku(copy) && readLineSku(sameNameDonor)) {
        copy.dictFields.sku = readLineSku(sameNameDonor);
        copy.productCode = copy.dictFields.sku;
      }
      if (!readLineBarcode(copy) && readLineBarcode(sameNameDonor)) {
        copy.dictFields.barcode = readLineBarcode(sameNameDonor);
        copy.barcode = copy.dictFields.barcode;
        copy.barcodes = [copy.barcode];
      }
      if (readLineSku(copy) || readLineBarcode(copy)) {
        filledRowCount += 1;
        next.push(copy);
        continue;
      }
    }

    const noSku = !copy.productCode.trim() && !String(copy.dictFields.sku ?? "").trim();
    const noBarcode = !copy.barcode.trim() && !String(copy.dictFields.barcode ?? "").trim();

    if (noSku) {
      const sku = nextAiSku(skus);
      copy.dictFields.sku = sku;
      copy.productCode = sku;
    }
    if (noBarcode) {
      const bc = randomAiBarcode(barcodes);
      copy.dictFields.barcode = bc;
      copy.barcode = bc;
      copy.barcodes = [bc];
    }

    filledRowCount += 1;
    next.push(copy);
  }

  return { lines: next, filledRowCount };
}

export const AI_CODE_FILL_ANNOUNCEMENT =
  "本次识别的商品中没有条码和商品编号的我已经随机给您生成，您可以自行调整。";
