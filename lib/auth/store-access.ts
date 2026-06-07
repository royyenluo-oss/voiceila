import type { Pool } from "pg";

/** 当前用户可访问门店：本人 owner 门店 + 所在商户下全部门店（店员） */
export async function getAccessibleStoreIds(pool: Pool, userId: string): Promise<string[]> {
  const r = await pool.query<{ id: string }>(
    `SELECT DISTINCT s.id
     FROM stores s
     WHERE s.owner_user_id = $1::uuid
        OR s.owner_user_id IN (
          SELECT m.owner_user_id
          FROM merchants m
          JOIN merchant_user_roles ur ON ur.merchant_id = m.id
          WHERE ur.user_id = $1::uuid
        )`,
    [userId]
  );
  return r.rows.map((row) => row.id);
}

/** 兼容旧命名：当前语义已扩展为 owner + 店员可访问门店 */
export async function userOwnsStore(pool: Pool, userId: string, storeId: string): Promise<boolean> {
  const ids = await getAccessibleStoreIds(pool, userId);
  return ids.includes(storeId);
}

export async function assertUserOwnsStore(pool: Pool, userId: string, storeId: string): Promise<void> {
  if (!(await userOwnsStore(pool, userId, storeId))) {
    throw new Error("无权访问该门店");
  }
}
