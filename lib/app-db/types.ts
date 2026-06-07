export type DbError = { message: string; code?: string; details?: string };

export type DbResult<T = any> = {
  data: T | null;
  error: DbError | null;
  count?: number | null;
};

export type DbFilter =
  | { kind: "eq"; column: string; value: unknown }
  | { kind: "in"; column: string; values: unknown[] }
  | { kind: "gte"; column: string; value: unknown }
  | { kind: "lte"; column: string; value: unknown }
  | { kind: "gt"; column: string; value: unknown }
  | { kind: "ilike"; column: string; value: string }
  | { kind: "orIlike"; columns: string[]; value: string }
  | { kind: "colcmp"; column: string; op: "lt" | "gt" | "lte" | "gte"; rhsColumn: string };

export type DbRequest = {
  table: string;
  operation: "select" | "insert" | "update" | "delete" | "upsert";
  columns: string | null;
  countExactHead?: boolean;
  filters: DbFilter[];
  orderBy: { column: string; ascending: boolean }[];
  limit?: number;
  offset?: number;
  resultMode?: "single" | "maybeSingle";
  returningColumns?: string | null;
  insertRows?: Record<string, unknown>[];
  updatePatch?: Record<string, unknown>;
  upsertOnConflict?: string;
};
