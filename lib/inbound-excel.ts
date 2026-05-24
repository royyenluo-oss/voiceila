import * as XLSX from "xlsx";
import { newInboundLine, type InboundLineDraft, type SizeKey, STOCK_SIZES } from "@/lib/inbound-types";
import { mergeDraftLines } from "@/lib/inbound-merge";

function norm(s: unknown) {
  return String(s ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

function num(s: unknown) {
  const n = Number(String(s ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function int(s: unknown) {
  return Math.max(0, Math.trunc(num(s)));
}

/** 表头归一：去空格、小写 */
function headerKey(k: string) {
  return k.replace(/\s/g, "").toLowerCase();
}

function findColumnKey(headers: string[], patterns: string[]): string | null {
  const lo = headers.map((h) => ({ h, k: headerKey(h) }));
  for (const p of patterns) {
    const pk = headerKey(p);
    const hit = lo.find(({ k }) => k === pk || k.includes(pk) || pk.includes(k));
    if (hit) return hit.h;
  }
  return null;
}

export type ExcelField =
  | "sku"
  | "productName"
  | "style"
  | "color"
  | "size"
  | "quantity"
  | "cost"
  | "sale"
  | "member";

export type ExcelColumnMapping = Partial<Record<ExcelField, string>>;

export type ExcelParseResult = {
  lines: InboundLineDraft[];
  headers: string[];
  warnings: string[];
  /** 自动匹配未找到的字段（便于弹窗手动映射） */
  missingFields: ExcelField[];
};

const FIELD_PATTERNS: Record<ExcelField, string[]> = {
  sku: ["sku", "货号", "款号", "商品编号", "编号", "条码"],
  productName: ["商品名称", "品名", "款名", "名称"],
  style: ["款式", "型号", "款型"],
  color: ["颜色", "色号", "色系"],
  size: ["尺码", "size", "号型", "码数"],
  quantity: ["数量", "件数", "入库数量", "入库数"],
  cost: ["成本", "进价", "成本价"],
  sale: ["售价", "卖价", "吊牌价", "零售价", "销售价"],
  member: ["会员价", "会员售价"],
};

function sheetToObjects(buffer: ArrayBuffer, sheetIndex = 0): { rows: Record<string, unknown>[]; headers: string[] } {
  const wb = XLSX.read(buffer, { type: "array" });
  const name = wb.SheetNames[sheetIndex] ?? wb.SheetNames[0];
  const ws = wb.Sheets[name];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });
  const filtered = rows.filter((r) => Object.values(r).some((v) => norm(v) !== ""));
  const headers = filtered.length > 0 ? Object.keys(filtered[0]) : [];
  return { rows: filtered, headers };
}

function autoMapping(headers: string[]): ExcelColumnMapping {
  const m: ExcelColumnMapping = {};
  (Object.keys(FIELD_PATTERNS) as ExcelField[]).forEach((field) => {
    const key = findColumnKey(headers, FIELD_PATTERNS[field]);
    if (key) m[field] = key;
  });
  for (const sz of STOCK_SIZES) {
    if (headers.some((h) => headerKey(h) === sz || headerKey(h) === `${sz}码`)) {
      /* wide columns detected separately */
    }
  }
  return m;
}

function sizeColumnKeys(headers: string[]): Partial<Record<SizeKey, string>> {
  const out: Partial<Record<SizeKey, string>> = {};
  for (const h of headers) {
    const k = headerKey(h);
    for (const sz of STOCK_SIZES) {
      if (k === sz || k === `${sz}码` || k === `s${sz}`) {
        out[sz] = h;
        break;
      }
    }
  }
  return out;
}

function getCell(row: Record<string, unknown>, col: string | undefined) {
  if (!col) return "";
  return row[col];
}

/**
 * 解析 Excel：自动表头匹配 + 可选手动映射（传入 overrides 覆盖自动结果）
 */
export function parseInboundExcel(
  buffer: ArrayBuffer,
  productTypeId: string,
  overrides?: ExcelColumnMapping
): ExcelParseResult {
  const { rows, headers } = sheetToObjects(buffer);
  const warnings: string[] = [];
  if (rows.length === 0) {
    return { lines: [], headers, warnings: ["Excel 无有效数据行"], missingFields: ["sku", "style", "color", "size", "quantity"] };
  }

  const auto = autoMapping(headers);
  const m: ExcelColumnMapping = { ...auto, ...overrides };
  const sizeCols = sizeColumnKeys(headers);

  const missing: ExcelField[] = [];
  const hasWideSizes = STOCK_SIZES.some((sz) => sizeCols[sz]);
  const hasIdCol = Boolean(m.sku || m.productName || m.style);
  if (!hasIdCol) {
    missing.push("sku");
    missing.push("productName");
    missing.push("style");
  }
  if (!hasWideSizes) {
    if (!m.size) missing.push("size");
    if (!m.quantity) missing.push("quantity");
  }

  const lines: InboundLineDraft[] = [];

  for (const row of rows) {
    const line = newInboundLine(productTypeId);
    line.productCode = norm(getCell(row, m.sku));
    line.productName = norm(getCell(row, m.productName));
    line.style = norm(getCell(row, m.style));
    line.color = norm(getCell(row, m.color)) || "未填";
    line.costPrice = Math.max(0, num(getCell(row, m.cost)));
    line.salePrice = Math.max(0, num(getCell(row, m.sale)));
    line.memberSalePrice = Math.max(0, num(getCell(row, m.member)));

    if (hasWideSizes) {
      let any = false;
      for (const sz of STOCK_SIZES) {
        const col = sizeCols[sz];
        const q = int(getCell(row, col));
        if (q > 0) any = true;
        line.sizeQty[sz] = q;
      }
      if (!any) continue;
    } else {
      const szRaw = norm(getCell(row, m.size));
      const digits = szRaw.replace(/\D/g, "");
      const sz = (STOCK_SIZES.includes(digits as SizeKey) ? digits : STOCK_SIZES.includes(szRaw as SizeKey) ? szRaw : null) as SizeKey | null;
      if (!sz) {
        warnings.push(`跳过一行：无法解析尺码「${szRaw}」`);
        continue;
      }
      line.sizeQty[sz] = Math.max(0, int(getCell(row, m.quantity)));
      if (line.sizeQty[sz] <= 0) continue;
    }

    if (!line.productCode && !line.style && !line.productName) continue;
    lines.push(line);
  }

  const merged = mergeDraftLines(lines);
  const missingFields = merged.length === 0 && rows.length > 0 ? missing : [];
  if (merged.length === 0 && rows.length > 0) {
    warnings.push("未识别到有效行，请检查模板或手动映射列名");
  }
  return { lines: merged, headers, warnings, missingFields };
}
