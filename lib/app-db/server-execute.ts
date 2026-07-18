import type { Pool, QueryResult } from "pg";
import { assertAllowedTable } from "./allowlist";
import type { DbError, DbFilter, DbRequest, DbResult } from "./types";

const IDENT = /^[a-z_][a-z0-9_]*$/;

function qIdent(name: string): string {
  if (!IDENT.test(name)) throw new Error(`Invalid identifier: ${name}`);
  return `"${name.replace(/"/g, '""')}"`;
}

function assertSelectColumns(expr: string | null): string {
  if (!expr || expr.trim() === "") return "*";
  const t = expr.trim();
  if (t === "*") return "*";
  const parts = t.split(",").map((s) => s.trim()).filter(Boolean);
  for (const p of parts) {
    if (!IDENT.test(p)) throw new Error(`Invalid select column: ${p}`);
  }
  return parts.map((p) => qIdent(p)).join(", ");
}

function hasEmptyInFilter(filters: DbFilter[]): boolean {
  return filters.some((f) => f.kind === "in" && f.values.length === 0);
}

function buildWhere(
  filters: DbFilter[],
  startIdx: number
): { sql: string; values: unknown[]; nextIdx: number } {
  const parts: string[] = [];
  const values: unknown[] = [];
  let i = startIdx;
  for (const f of filters) {
    if (f.kind === "eq") {
      if (f.value === null || f.value === undefined) {
        parts.push(`${qIdent(f.column)} IS NULL`);
      } else {
        parts.push(`${qIdent(f.column)} = $${i}`);
        values.push(f.value);
        i++;
      }
    } else if (f.kind === "in") {
      if (f.values.length === 0) continue;
      const slots = f.values.map(() => {
        const s = `$${i}`;
        i++;
        return s;
      });
      values.push(...f.values);
      parts.push(`${qIdent(f.column)} IN (${slots.join(", ")})`);
    } else if (f.kind === "gte") {
      parts.push(`${qIdent(f.column)} >= $${i}`);
      values.push(f.value);
      i++;
    } else if (f.kind === "lte") {
      parts.push(`${qIdent(f.column)} <= $${i}`);
      values.push(f.value);
      i++;
    } else if (f.kind === "gt") {
      parts.push(`${qIdent(f.column)} > $${i}`);
      values.push(f.value);
      i++;
    } else if (f.kind === "ilike") {
      parts.push(`${qIdent(f.column)} ILIKE $${i}`);
      values.push(f.value);
      i++;
    } else if (f.kind === "orIlike") {
      const orParts = f.columns.map((col) => `${qIdent(col)} ILIKE $${i}`);
      parts.push(`(${orParts.join(" OR ")})`);
      values.push(f.value);
      i++;
    } else if (f.kind === "colcmp") {
      parts.push(`${qIdent(f.column)} ${f.op} ${qIdent(f.rhsColumn)}`);
    }
  }
  const sql = parts.length ? `WHERE ${parts.join(" AND ")}` : "";
  return { sql, values, nextIdx: i };
}

function orderSql(orderBy: { column: string; ascending: boolean }[]): string {
  if (!orderBy.length) return "";
  const bits = orderBy.map((o) => {
    if (!IDENT.test(o.column)) throw new Error(`Invalid order column: ${o.column}`);
    return `${qIdent(o.column)} ${o.ascending ? "ASC" : "DESC"}`;
  });
  return `ORDER BY ${bits.join(", ")}`;
}

function normalizeRow(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!IDENT.test(k)) throw new Error(`Invalid row key: ${k}`);
    if (v === undefined) continue;
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
}

function mergeInsertColumns(rows: Record<string, unknown>[]): string[] {
  const keys = new Set<string>();
  for (const r of rows) {
    for (const k of Object.keys(normalizeRow(r))) keys.add(k);
  }
  return [...keys].sort();
}

function pgErr(e: unknown): DbError {
  if (e && typeof e === "object" && "message" in e) {
    const m = String((e as { message: unknown }).message);
    const code = "code" in e ? String((e as { code: unknown }).code) : undefined;
    return { message: m, code };
  }
  return { message: String(e) };
}

export async function executeDbRequest(pool: Pool, req: DbRequest): Promise<DbResult> {
  try {
    assertAllowedTable(req.table);
    const tq = qIdent(req.table);

    if (req.operation === "select") {
      if (hasEmptyInFilter(req.filters)) {
        if (req.countExactHead) {
          return { data: null, error: null, count: 0 };
        }
        return { data: [], error: null, count: null };
      }

      const { sql: whereSql, values: wvals } = buildWhere(req.filters, 1);
      const ord = orderSql(req.orderBy);
      // P2.1: 强制默认和最大 LIMIT，即使用户未传值
      const MAX_LIMIT = 1000;
      const DEFAULT_LIMIT = 100;
      const lim =
        req.limit != null
          ? `LIMIT ${Math.min(MAX_LIMIT, Math.max(1, Math.floor(req.limit)))}`
          : `LIMIT ${DEFAULT_LIMIT}`;
      const off =
        req.offset != null ? `OFFSET ${Math.max(0, Math.floor(req.offset))}` : "";

      if (req.countExactHead) {
        const q = `SELECT COUNT(*)::int AS c FROM ${tq} ${whereSql}`;
        const r = await pool.query<{ c: number }>(q, wvals);
        return { data: null, error: null, count: r.rows[0]?.c ?? 0 };
      }

      const cols = assertSelectColumns(req.columns);
      const q = `SELECT ${cols} FROM ${tq} ${whereSql} ${ord} ${lim} ${off}`.replace(/\s+/g, " ").trim();
      const r: QueryResult = await pool.query(q, wvals);
      const rows = r.rows as unknown[];

      if (req.resultMode === "single") {
        if (rows.length === 0) {
          return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
        }
        if (rows.length > 1) {
          return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
        }
        return { data: rows[0], error: null };
      }
      if (req.resultMode === "maybeSingle") {
        if (rows.length > 1) {
          return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
        }
        return { data: rows[0] ?? null, error: null };
      }

      return { data: rows, error: null };
    }

    if (req.operation === "delete") {
      if (!req.filters.length) throw new Error("Refusing DELETE without filters");
      const { sql: whereSql, values: wvals } = buildWhere(req.filters, 1);
      const q = `DELETE FROM ${tq} ${whereSql}`;
      await pool.query(q, wvals);
      return { data: null, error: null };
    }

    if (req.operation === "update") {
      if (!req.filters.length) throw new Error("Refusing UPDATE without filters");
      const patch = req.updatePatch ? normalizeRow(req.updatePatch) : {};
      const keys = Object.keys(patch);
      if (!keys.length) throw new Error("UPDATE with empty patch");
      const setParts: string[] = [];
      const values: unknown[] = [];
      let i = 1;
      for (const k of keys) {
        setParts.push(`${qIdent(k)} = $${i}`);
        values.push(patch[k]);
        i++;
      }
      const { sql: whereSql, values: wvals, nextIdx } = buildWhere(req.filters, i);
      values.push(...wvals);
      const q = `UPDATE ${tq} SET ${setParts.join(", ")} ${whereSql}`;
      await pool.query(q, values);
      return { data: null, error: null };
    }

    if (req.operation === "insert" || req.operation === "upsert") {
      const rowsIn = req.insertRows ?? [];
      if (!rowsIn.length) throw new Error("INSERT with no rows");
      const rows = rowsIn.map((r) => normalizeRow(r));
      const cols = mergeInsertColumns(rows);
      if (!cols.length) throw new Error("INSERT with empty rows");

      const valueGroups: string[] = [];
      const flat: unknown[] = [];
      let p = 1;
      for (const row of rows) {
        const slots: string[] = [];
        for (const c of cols) {
          slots.push(`$${p}`);
          flat.push(row[c] ?? null);
          p++;
        }
        valueGroups.push(`(${slots.join(", ")})`);
      }

      const colList = cols.map((c) => qIdent(c)).join(", ");
      let q: string;
      if (req.operation === "upsert" && req.upsertOnConflict) {
        const conflictCols = req.upsertOnConflict
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        for (const c of conflictCols) {
          if (!IDENT.test(c)) throw new Error(`Invalid onConflict: ${c}`);
        }
        const conflictSql = conflictCols.map((c) => qIdent(c)).join(", ");
        const updateCols = cols.filter((c) => !conflictCols.includes(c));
        const setSql =
          updateCols.length > 0
            ? updateCols.map((c) => `${qIdent(c)} = EXCLUDED.${qIdent(c)}`).join(", ")
            : cols.map((c) => `${qIdent(c)} = EXCLUDED.${qIdent(c)}`).join(", ");
        q = `INSERT INTO ${tq} (${colList}) VALUES ${valueGroups.join(", ")} ON CONFLICT (${conflictSql}) DO UPDATE SET ${setSql}`;
      } else {
        q = `INSERT INTO ${tq} (${colList}) VALUES ${valueGroups.join(", ")}`;
      }

      if (req.returningColumns) {
        const ret = assertSelectColumns(req.returningColumns);
        q += ` RETURNING ${ret}`;
        const r = await pool.query(q, flat);
        const outRows = r.rows as unknown[];
        if (req.resultMode === "single") {
          if (outRows.length !== 1) {
            return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
          }
          return { data: outRows[0], error: null };
        }
        if (req.resultMode === "maybeSingle") {
          if (outRows.length > 1) {
            return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
          }
          return { data: outRows[0] ?? null, error: null };
        }
        return { data: outRows, error: null };
      }

      await pool.query(q, flat);
      return { data: null, error: null };
    }

    return { data: null, error: { message: `Unsupported operation: ${(req as DbRequest).operation}` } };
  } catch (e) {
    return { data: null, error: pgErr(e) };
  }
}
