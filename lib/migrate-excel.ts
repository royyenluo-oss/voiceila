import * as XLSX from "xlsx";
import type { MigrateInventoryRow, MigrateMemberRow, MigrateOrderRow } from "@/lib/migrate-parsers";

const MAX_BYTES = 12 * 1024 * 1024;
const ALLOW_EXT = /\.(xlsx|xls)$/i;

export function assertExcelFile(file: File): void {
  if (!ALLOW_EXT.test(file.name)) {
    throw new Error("仅支持 .xlsx / .xls 格式");
  }
  if (file.size > MAX_BYTES) {
    throw new Error(`文件过大（>${Math.floor(MAX_BYTES / 1024 / 1024)}MB），请拆分后上传`);
  }
}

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

function normKey(s: string) {
  return s.replace(/\s/g, "").toLowerCase();
}

function pickSheet(wb: XLSX.WorkBook, prefers: string[], avoid: RegExp): string {
  const names = wb.SheetNames ?? [];
  for (const p of prefers) {
    const hit = names.find((n) => n === p || n.includes(p));
    if (hit && !avoid.test(hit)) return hit;
  }
  const rest = names.filter((n) => !avoid.test(n));
  return rest[0] ?? names[0] ?? "";
}

function sheetToMatrix(ws: XLSX.WorkSheet): string[][] {
  const aoa = XLSX.utils.sheet_to_json<(string | number | boolean | null | undefined)[]>(ws, {
    header: 1,
    defval: "",
    raw: false,
  });
  return (aoa as unknown[][]).map((row) => row.map((c) => norm(c)));
}

function rowEmpty(row: string[]) {
  return row.every((c) => !c);
}

function rowSkipMeta(row: string[]) {
  const j = row.join(" ");
  if (/^示例|^样例|^填写说明|^项\b|^说明\b/i.test(row[0] ?? "")) return true;
  if (/填写说明|使用说明|readme/i.test(j)) return true;
  return false;
}

function scoreInventoryHeader(cells: string[]) {
  const j = cells.map(normKey).join("|");
  let s = 0;
  if (/商品类型|^类型$|producttype|category/.test(j)) s += 1;
  if (/商品名称|款式|名称|品名|style|name|productname|title/.test(j)) s += 3;
  if (/条码|货号|sku|barcode|productcode|编码|编号/.test(j)) s += 3;
  if (/颜色|colour|color/.test(j)) s += 1;
  if (/尺码|码数|size/.test(j)) s += 1;
  if (/数量|件数|qty|quantity/.test(j)) s += 2;
  if (/成本|进价|cost/.test(j)) s += 1;
  if (/售价|零售|sale|price/.test(j)) s += 1;
  return s;
}

function scoreMemberHeader(cells: string[]) {
  const j = cells.map(normKey).join("|");
  let s = 0;
  if (/会员|卡号|member|memberno|no/.test(j)) s += 3;
  if (/姓名|名字|name/.test(j)) s += 1;
  if (/手机|电话|phone|mobile|tel/.test(j)) s += 3;
  if (/性别|gender/.test(j)) s += 1;
  if (/生日|birth/.test(j)) s += 1;
  if (/等级|level/.test(j)) s += 1;
  if (/余额|balance/.test(j)) s += 1;
  if (/积分|point/.test(j)) s += 1;
  return s;
}

function scoreOrderHeader(cells: string[]) {
  const j = cells.map(normKey).join("|");
  let s = 0;
  if (/订单|单号|order|orderno/.test(j)) s += 3;
  if (/客户|会员|customer|buyer/.test(j)) s += 1;
  if (/明细|摘要|商品|line|detail|desc/.test(j)) s += 1;
  if (/金额|合计|实付|amount|total/.test(j)) s += 2;
  if (/支付|pay/.test(j)) s += 1;
  if (/时间|日期|date|time/.test(j)) s += 2;
  return s;
}

function findHeaderRow(aoa: string[][], scorer: (row: string[]) => number, minScore: number) {
  let best = -1;
  let bestIdx = 0;
  const limit = Math.min(30, aoa.length);
  for (let i = 0; i < limit; i++) {
    const row = aoa[i];
    if (rowEmpty(row) || rowSkipMeta(row)) continue;
    const sc = scorer(row);
    if (sc > best) {
      best = sc;
      bestIdx = i;
    }
  }
  if (best < minScore) {
    for (let i = 0; i < Math.min(25, aoa.length); i++) {
      const row = aoa[i];
      if (!rowEmpty(row) && !rowSkipMeta(row)) return i;
    }
  }
  return bestIdx;
}

function buildHeaderMap(headerRow: string[], fields: { key: string; aliases: string[] }[]) {
  const map = new Map<string, number>();
  const cells = headerRow.map((h) => normKey(h));
  for (const { key, aliases } of fields) {
    let found = -1;
    for (let c = 0; c < cells.length; c++) {
      const cell = cells[c];
      if (!cell) continue;
      if (aliases.some((a) => cell === normKey(a) || cell.includes(normKey(a)) || normKey(a).includes(cell))) {
        found = c;
        break;
      }
    }
    if (found >= 0) map.set(key, found);
  }
  return map;
}

function cellAt(row: string[], map: Map<string, number>, key: string) {
  const i = map.get(key);
  if (i === undefined) return "";
  return norm(row[i]);
}

const INV_FIELDS: { key: string; aliases: string[] }[] = [
  { key: "product_type_name", aliases: ["商品类型", "类型", "product type", "category", "品类"] },
  { key: "style", aliases: ["商品名称", "名称", "款式", "品名", "style", "name", "product name", "title"] },
  { key: "product_code", aliases: ["条码", "商品编号", "编号", "货号", "SKU", "sku", "barcode", "编码"] },
  { key: "color", aliases: ["颜色", "colour", "color"] },
  { key: "size", aliases: ["尺码", "码数", "size"] },
  { key: "quantity", aliases: ["数量", "件数", "qty", "quantity"] },
  { key: "cost_price", aliases: ["成本价", "成本", "进价", "cost"] },
  { key: "sale_price", aliases: ["售价", "零售价", "销售价", "sale price", "price", "单价"] },
];

const MEM_FIELDS: { key: string; aliases: string[] }[] = [
  { key: "member_no", aliases: ["会员编号", "卡号", "编号", "member no", "member id"] },
  { key: "name", aliases: ["姓名", "名字", "name", "会员姓名"] },
  { key: "phone", aliases: ["手机", "手机号", "电话", "phone", "mobile", "tel"] },
  { key: "gender", aliases: ["性别", "gender"] },
  { key: "birthday", aliases: ["生日", "birthday", "出生日期"] },
  { key: "level", aliases: ["等级", "级别", "level", "会员等级"] },
  { key: "balance", aliases: ["余额", "储值", "balance"] },
  { key: "points_balance", aliases: ["积分", "points", "积分余额"] },
];

const ORD_FIELDS: { key: string; aliases: string[] }[] = [
  { key: "order_no", aliases: ["订单编号", "订单号", "单号", "order no", "order id"] },
  { key: "customer_name", aliases: ["客户", "客户名称", "会员", "customer", "buyer"] },
  { key: "line_summary", aliases: ["商品明细", "明细", "摘要", "line", "detail", "description"] },
  { key: "total_amount", aliases: ["订单金额", "金额", "合计", "实付", "total", "amount"] },
  { key: "pay_method", aliases: ["支付方式", "支付", "pay method", "payment"] },
  { key: "order_time", aliases: ["开单时间", "时间", "日期", "order time", "date", "created"] },
];

function parseFromMatrix(
  aoa: string[][],
  headerIdx: number,
  fields: { key: string; aliases: string[] }[],
  build: (row: string[], map: Map<string, number>) => Record<string, unknown> | null
): Record<string, unknown>[] {
  const headerRow = aoa[headerIdx] ?? [];
  const map = buildHeaderMap(headerRow, fields);
  const out: Record<string, unknown>[] = [];
  for (let ri = headerIdx + 1; ri < aoa.length; ri++) {
    const row = aoa[ri];
    if (rowEmpty(row) || rowSkipMeta(row)) continue;
    const obj = build(row, map);
    if (obj) out.push(obj);
  }
  return out;
}

export function parseInventoryExcel(file: ArrayBuffer): MigrateInventoryRow[] {
  const wb = XLSX.read(file, { type: "array" });
  const sheet = pickSheet(wb, ["库存导入", "库存", "Inventory"], /填写说明|说明$/i);
  const ws = wb.Sheets[sheet];
  if (!ws) return [];
  const aoa = sheetToMatrix(ws);
  const hi = findHeaderRow(aoa, scoreInventoryHeader, 4);
  const raw = parseFromMatrix(aoa, hi, INV_FIELDS, (row, map) => {
    const o: Record<string, unknown> = {};
    for (const f of INV_FIELDS) {
      o[f.key] = cellAt(row, map, f.key);
    }
    return o;
  });
  return raw.map((r) => ({
    product_type_name: norm(r.product_type_name),
    style: norm(r.style),
    product_code: norm(r.product_code),
    color: norm(r.color) || "默认",
    size: norm(r.size) || "均码",
    quantity: Math.max(1, int(r.quantity)),
    cost_price: num(r.cost_price),
    sale_price: num(r.sale_price),
  }));
}

export function parseMemberExcel(file: ArrayBuffer): MigrateMemberRow[] {
  const wb = XLSX.read(file, { type: "array" });
  const sheet = pickSheet(wb, ["会员导入", "会员", "Members"], /填写说明|说明$/i);
  const ws = wb.Sheets[sheet];
  if (!ws) return [];
  const aoa = sheetToMatrix(ws);
  const hi = findHeaderRow(aoa, scoreMemberHeader, 3);
  const raw = parseFromMatrix(aoa, hi, MEM_FIELDS, (row, map) => {
    const o: Record<string, unknown> = {};
    for (const f of MEM_FIELDS) o[f.key] = cellAt(row, map, f.key);
    return o;
  });
  return raw.map((r) => ({
    member_no: norm(r.member_no),
    name: norm(r.name),
    phone: norm(r.phone).replace(/\s/g, ""),
    gender: norm(r.gender),
    birthday: norm(r.birthday).replace(/\//g, "-").slice(0, 10),
    level: norm(r.level) || "普通",
    balance: num(r.balance),
    points_balance: int(r.points_balance),
  }));
}

export function parseOrderExcel(file: ArrayBuffer): MigrateOrderRow[] {
  const wb = XLSX.read(file, { type: "array" });
  const sheet = pickSheet(wb, ["订单导入", "订单", "Orders"], /填写说明|说明$/i);
  const ws = wb.Sheets[sheet];
  if (!ws) return [];
  const aoa = sheetToMatrix(ws);
  const hi = findHeaderRow(aoa, scoreOrderHeader, 3);
  const raw = parseFromMatrix(aoa, hi, ORD_FIELDS, (row, map) => {
    const o: Record<string, unknown> = {};
    for (const f of ORD_FIELDS) o[f.key] = cellAt(row, map, f.key);
    return o;
  });
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  return raw.map((r) => ({
    order_no: norm(r.order_no),
    customer_name: norm(r.customer_name),
    line_summary: norm(r.line_summary),
    total_amount: num(r.total_amount),
    pay_method: norm(r.pay_method) || "现金",
    order_time: norm(r.order_time) || now,
  }));
}
