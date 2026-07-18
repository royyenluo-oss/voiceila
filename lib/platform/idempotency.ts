import type { Pool } from "pg";

/**
 * 请求幂等记录服务：相同 idempotencyKey 的重复请求只产生一次业务结果。
 * 依赖 api_idempotency_records 表（见 postgres/migrations/）。
 */
export async function withIdempotency<T>(
  pool: Pool,
  idempotencyKey: string,
  scope: string,
  fn: () => Promise<T>
): Promise<{ result: T; replayed: boolean }> {
  const key = `${scope}:${idempotencyKey}`;

  const ins = await pool.query(
    `INSERT INTO api_idempotency_records (key, status, created_at)
     VALUES ($1, 'pending', now())
     ON CONFLICT (key) DO NOTHING
     RETURNING id`,
    [key]
  );

  if (ins.rows.length === 0) {
    const cached = await pool.query<{ result: unknown; status: string }>(
      `SELECT result, status FROM api_idempotency_records WHERE key = $1`,
      [key]
    );
    const row = cached.rows[0];
    if (row?.status === "completed" && row.result != null) {
      return { result: row.result as T, replayed: true };
    }
    throw new Error("DUPLICATE_REQUEST_IN_PROGRESS");
  }

  try {
    const result = await fn();
    await pool.query(
      `UPDATE api_idempotency_records
       SET status = 'completed', result = $2, completed_at = now()
       WHERE key = $1`,
      [key, JSON.stringify(result)]
    );
    return { result, replayed: false };
  } catch (e) {
    await pool.query(
      `DELETE FROM api_idempotency_records WHERE key = $1 AND status = 'pending'`,
      [key]
    );
    throw e;
  }
}

/** 检查幂等键是否已完成（不创建新记录） */
export async function checkIdempotency<T>(
  pool: Pool,
  idempotencyKey: string,
  scope: string
): Promise<T | null> {
  const key = `${scope}:${idempotencyKey}`;
  const r = await pool.query<{ result: unknown; status: string }>(
    `SELECT result, status FROM api_idempotency_records WHERE key = $1`,
    [key]
  );
  const row = r.rows[0];
  if (row?.status === "completed" && row.result != null) {
    return row.result as T;
  }
  return null;
}
