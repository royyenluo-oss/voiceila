import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getAccessibleStoreIds } from "@/lib/auth/store-access";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const pool = getPool();
  const ids = await getAccessibleStoreIds(pool, userId);
  if (!ids.length) return jsonOk({ stores: [] });

  const r = await pool.query<{ id: string; name: string; address: string | null; contact: string | null }>(
    `SELECT id, name, address, contact FROM stores WHERE id = ANY($1::uuid[]) ORDER BY created_at`,
    [ids]
  );
  return jsonOk({ stores: r.rows });
}
