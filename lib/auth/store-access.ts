import type { Pool } from "pg";

/** 校验当前用户是否为门店 owner */
export async function userOwnsStore(pool: Pool, userId: string, storeId: string): Promise<boolean> {
  const r = await pool.query<{ ok: number }>(
    `SELECT 1 AS ok FROM stores WHERE id = $1::uuid AND owner_user_id = $2::uuid LIMIT 1`,
    [storeId, userId]
  );
  return r.rows.length > 0;
}

export async function assertUserOwnsStore(pool: Pool, userId: string, storeId: string): Promise<void> {
  if (!(await userOwnsStore(pool, userId, storeId))) {
    throw new Error("无权访问该门店");
  }
}
