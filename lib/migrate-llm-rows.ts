import type { MigrateInventoryRow, MigrateMemberRow, MigrateOrderRow } from "@/lib/migrate-parsers";

function extractJsonObject(raw: string): unknown {
  const t = raw.trim();
  const start = t.indexOf("{");
  const end = t.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) throw new Error("模型未返回 JSON 对象");
  return JSON.parse(t.slice(start, end + 1)) as unknown;
}

type LlmInv = {
  product_type_name?: string;
  style?: string;
  product_code?: string;
  color?: string;
  size?: string;
  quantity?: number;
  cost_price?: number;
  sale_price?: number;
  size_columns?: { size?: string; qty?: number }[];
};

function num(v: unknown) {
  const n = Number(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function intQty(v: unknown) {
  return Math.max(1, Math.trunc(num(v) || 1));
}

function str(v: unknown) {
  return String(v ?? "").trim();
}

/** 将模型返回的库存行展开（含 size_columns） */
export function flattenInventoryLlmRows(rows: unknown): MigrateInventoryRow[] {
  if (!rows || typeof rows !== "object" || !("rows" in rows)) throw new Error("JSON 缺少 rows");
  const arr = (rows as { rows: unknown }).rows;
  if (!Array.isArray(arr)) throw new Error("rows 不是数组");
  const out: MigrateInventoryRow[] = [];

  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const r = item as LlmInv;
    const base: MigrateInventoryRow = {
      product_type_name: str(r.product_type_name),
      style: str(r.style),
      product_code: str(r.product_code),
      color: str(r.color) || "默认",
      size: str(r.size) || "均码",
      quantity: intQty(r.quantity),
      cost_price: Math.max(0, num(r.cost_price)),
      sale_price: Math.max(0, num(r.sale_price)),
    };
    const cols = Array.isArray(r.size_columns) ? r.size_columns : [];
    const validCols = cols
      .map((c) => ({ size: str(c?.size), qty: Math.max(0, Math.trunc(num(c?.qty))) }))
      .filter((c) => c.size && c.qty > 0);
    if (validCols.length > 0) {
      for (const c of validCols) {
        out.push({
          ...base,
          size: c.size,
          quantity: c.qty,
        });
      }
      continue;
    }
    if (!base.style && !base.product_code) continue;
    out.push(base);
  }
  return out;
}

export function flattenMemberLlmRows(rows: unknown): MigrateMemberRow[] {
  if (!rows || typeof rows !== "object" || !("rows" in rows)) throw new Error("JSON 缺少 rows");
  const arr = (rows as { rows: unknown }).rows;
  if (!Array.isArray(arr)) throw new Error("rows 不是数组");
  return arr
    .filter((x) => x && typeof x === "object")
    .map((x) => {
      const r = x as Record<string, unknown>;
      return {
        member_no: str(r.member_no),
        name: str(r.name),
        phone: str(r.phone).replace(/\s/g, ""),
        gender: str(r.gender),
        birthday: str(r.birthday).replace(/\//g, "-").slice(0, 10),
        level: str(r.level) || "普通",
        balance: Math.max(0, num(r.balance)),
        points_balance: Math.max(0, Math.trunc(num(r.points_balance))),
      };
    });
}

export function flattenOrderLlmRows(rows: unknown): MigrateOrderRow[] {
  if (!rows || typeof rows !== "object" || !("rows" in rows)) throw new Error("JSON 缺少 rows");
  const arr = (rows as { rows: unknown }).rows;
  if (!Array.isArray(arr)) throw new Error("rows 不是数组");
  const now = new Date().toISOString().slice(0, 19).replace("T", " ");
  return arr
    .filter((x) => x && typeof x === "object")
    .map((x) => {
      const r = x as Record<string, unknown>;
      return {
        order_no: str(r.order_no),
        customer_name: str(r.customer_name) || "散客",
        line_summary: str(r.line_summary) || "（导入）",
        total_amount: Math.max(0, num(r.total_amount)),
        pay_method: str(r.pay_method) || "现金",
        order_time: str(r.order_time) || now,
      };
    });
}

export function parseMigrateLlmJson(dataKind: "inventory" | "member" | "order", modelText: string) {
  const j = extractJsonObject(modelText);
  if (dataKind === "inventory") return { kind: "inventory" as const, rows: flattenInventoryLlmRows(j) };
  if (dataKind === "member") return { kind: "member" as const, rows: flattenMemberLlmRows(j) };
  return { kind: "order" as const, rows: flattenOrderLlmRows(j) };
}
