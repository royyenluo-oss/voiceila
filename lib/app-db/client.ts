import type { DbError, DbFilter, DbRequest, DbResult } from "./types";

const IDENT = /^[a-z_][a-z0-9_]*$/;

function assertCol(name: string) {
  if (!IDENT.test(name)) throw new Error(`Invalid column name: ${name}`);
}

async function postExecute(fetchImpl: typeof fetch, body: DbRequest): Promise<DbResult<any>> {
  const res = await fetchImpl("/api/db/execute", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = (await res.json()) as DbResult<any> & { message?: string };
  if (!res.ok) {
    return {
      data: null,
      error: { message: j.error?.message ?? j.message ?? `HTTP ${res.status}` },
    };
  }
  return { data: j.data ?? null, error: j.error ?? null, count: j.count };
}

class QueryBuilder implements PromiseLike<DbResult<any>> {
  private r: DbRequest;

  constructor(
    table: string,
    private readonly fetchImpl: typeof fetch
  ) {
    assertCol(table);
    this.r = {
      table,
      operation: "select",
      columns: "*",
      filters: [],
      orderBy: [],
    };
  }

  select(columns: string, options?: { count?: "exact"; head?: boolean }) {
    if (this.r.operation === "insert" || this.r.operation === "update" || this.r.operation === "upsert") {
      this.r.returningColumns = columns;
    } else {
      this.r.operation = "select";
      this.r.columns = columns;
      if (options?.count === "exact" && options?.head) {
        this.r.countExactHead = true;
      }
    }
    return this;
  }

  insert(row: Record<string, unknown> | Record<string, unknown>[]) {
    this.r.operation = "insert";
    this.r.insertRows = Array.isArray(row) ? row : [row];
    return this;
  }

  upsert(row: Record<string, unknown>, options: { onConflict: string }) {
    this.r.operation = "upsert";
    this.r.insertRows = [row];
    this.r.upsertOnConflict = options.onConflict;
    return this;
  }

  update(patch: Record<string, unknown>) {
    this.r.operation = "update";
    this.r.updatePatch = patch;
    return this;
  }

  delete() {
    this.r.operation = "delete";
    return this;
  }

  eq(column: string, value: unknown) {
    assertCol(column);
    this.r.filters.push({ kind: "eq", column, value });
    return this;
  }

  in(column: string, values: unknown[]) {
    assertCol(column);
    this.r.filters.push({ kind: "in", column, values });
    return this;
  }

  gte(column: string, value: unknown) {
    assertCol(column);
    this.r.filters.push({ kind: "gte", column, value });
    return this;
  }

  lte(column: string, value: unknown) {
    assertCol(column);
    this.r.filters.push({ kind: "lte", column, value });
    return this;
  }

  gt(column: string, value: unknown) {
    assertCol(column);
    this.r.filters.push({ kind: "gt", column, value });
    return this;
  }

  ilike(column: string, pattern: string) {
    assertCol(column);
    this.r.filters.push({ kind: "ilike", column, value: pattern });
    return this;
  }

  orIlike(columns: string[], pattern: string) {
    for (const column of columns) assertCol(column);
    this.r.filters.push({ kind: "orIlike", columns, value: pattern });
    return this;
  }

  /** Compare column to another column (e.g. current_stock &lt; safe_stock). */
  filter(column: string, op: "lt" | "gt" | "lte" | "gte", rhsColumn: string) {
    assertCol(column);
    assertCol(rhsColumn);
    this.r.filters.push({ kind: "colcmp", column, op, rhsColumn });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    assertCol(column);
    const ascending = options?.ascending !== false;
    this.r.orderBy.push({ column, ascending });
    return this;
  }

  limit(n: number) {
    this.r.limit = n;
    return this;
  }

  offset(n: number) {
    this.r.offset = n;
    return this;
  }

  single() {
    this.r.resultMode = "single";
    return this;
  }

  maybeSingle() {
    this.r.resultMode = "maybeSingle";
    return this;
  }

  private async run(): Promise<DbResult<any>> {
    if (this.r.operation === "select" && hasEmptyIn(this.r.filters)) {
      if (this.r.countExactHead) return { data: null, error: null, count: 0 };
      return { data: [], error: null };
    }
    return postExecute(this.fetchImpl, { ...this.r });
  }

  then<TResult1 = DbResult<any>, TResult2 = never>(
    onfulfilled?: ((value: DbResult<any>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return this.run().then(onfulfilled as (v: DbResult<any>) => TResult1, onrejected);
  }
}

function hasEmptyIn(filters: DbFilter[]) {
  return filters.some((f) => f.kind === "in" && f.values.length === 0);
}

export type AppDbClient = ReturnType<typeof createAppDbClient>;

export function createAppDbClient(fetchImpl: typeof fetch = fetch) {
  return {
    from(table: string) {
      return new QueryBuilder(table, fetchImpl);
    },
    auth: {
      async getUser(): Promise<{ data: { user: { id: string } | null }; error: DbError | null }> {
        const res = await fetchImpl("/api/auth/session", { credentials: "include" });
        let j: { user?: { id: string } | null } = {};
        try {
          j = (await res.json()) as { user?: { id: string } | null };
        } catch {
          /* ignore */
        }
        if (!res.ok) {
          return { data: { user: null }, error: { message: `HTTP ${res.status}` } };
        }
        return { data: { user: j.user ?? null }, error: null };
      },
      async signInAnonymously(opts?: {
        options?: { data?: { login_type?: string; nickname?: string } };
      }): Promise<{ data: { user: { id: string } | null }; error: DbError | null }> {
        const loginType = opts?.options?.data?.login_type ?? "wechat_scan";
        const nickname = opts?.options?.data?.nickname ?? "用户";
        let res: Response;
        try {
          res = await fetchImpl("/api/auth/session", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ login_type: loginType, nickname }),
          });
        } catch (e) {
          return { data: { user: null }, error: { message: e instanceof Error ? e.message : "网络请求失败" } };
        }
        let j: { user?: { id: string }; error?: string; message?: string } = {};
        try {
          j = (await res.json()) as typeof j;
        } catch {
          if (!res.ok) {
            return { data: { user: null }, error: { message: `登录失败（HTTP ${res.status}）` } };
          }
          return { data: { user: null }, error: { message: "登录响应无效" } };
        }
        if (!res.ok) {
          return { data: { user: null }, error: { message: j.message ?? j.error ?? `HTTP ${res.status}` } };
        }
        return { data: { user: j.user ? { id: j.user.id } : null }, error: null };
      },
      async signInWithPassword(opts: {
        account: string;
        password: string;
        nickname?: string;
      }): Promise<{ data: { user: { id: string } | null }; error: DbError | null }> {
        let res: Response;
        try {
          res = await fetchImpl("/api/auth/session", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              login_type: "admin_password",
              account: opts.account,
              password: opts.password,
              nickname: opts.nickname ?? "管理员",
            }),
          });
        } catch (e) {
          return { data: { user: null }, error: { message: e instanceof Error ? e.message : "网络请求失败" } };
        }
        let j: { user?: { id: string }; message?: string } = {};
        try {
          j = (await res.json()) as typeof j;
        } catch {
          if (!res.ok) {
            return { data: { user: null }, error: { message: `登录失败（HTTP ${res.status}）` } };
          }
          return { data: { user: null }, error: { message: "登录响应无效" } };
        }
        if (!res.ok) {
          return { data: { user: null }, error: { message: j.message ?? `HTTP ${res.status}` } };
        }
        return { data: { user: j.user ? { id: j.user.id } : null }, error: null };
      },
      async signOut(): Promise<{ error: DbError | null }> {
        await fetchImpl("/api/auth/session", { method: "DELETE", credentials: "include" });
        return { error: null };
      },
    },
  };
}
