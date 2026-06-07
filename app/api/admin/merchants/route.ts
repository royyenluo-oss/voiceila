import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isPlatformAdminFromRequest } from "@/lib/auth/is-admin";
import { jsonErr, jsonOk } from "@/lib/api/json-error";

export async function GET(req: NextRequest) {
  if (!(await isPlatformAdminFromRequest(req))) return jsonErr("仅管理员可访问商户列表", 403);
  const pool = getPool();

  const r = await pool.query(
    `SELECT
      m.id,
      m.owner_user_id,
      m.shop_name,
      m.contact_name,
      m.contact_phone,
      COALESCE(
        (SELECT pa.phone FROM phone_accounts pa WHERE pa.id = m.owner_user_id LIMIT 1),
        (SELECT wu.bound_phone FROM wechat_users wu WHERE wu.user_id = m.owner_user_id LIMIT 1),
        m.contact_phone
      ) AS bound_phone,
      m.address,
      m.status,
      m.login_count,
      m.created_at,
      (SELECT COUNT(*)::int FROM stores s WHERE s.owner_user_id = m.owner_user_id) AS store_count,
      (SELECT COALESCE(SUM(ii.current_stock), 0)::bigint FROM inventory_items ii
        JOIN stores s ON s.id = ii.store_id WHERE s.owner_user_id = m.owner_user_id) AS total_stock,
      (SELECT COALESCE(SUM(ii.current_stock * ii.cost_price), 0)::numeric FROM inventory_items ii
        JOIN stores s ON s.id = ii.store_id WHERE s.owner_user_id = m.owner_user_id) AS total_cost,
      (SELECT COALESCE(SUM(so.total_amount), 0)::numeric FROM sales_orders so
        JOIN stores s ON s.id = so.store_id WHERE s.owner_user_id = m.owner_user_id AND so.order_kind = 'sale') AS total_sales,
      (
        SELECT string_agg(city, '、')
        FROM (
          SELECT DISTINCT split_part(trim(s.address), ' ', 2) AS city
          FROM stores s
          WHERE s.owner_user_id = m.owner_user_id AND s.address IS NOT NULL AND trim(s.address) <> ''
          LIMIT 3
        ) sub
        WHERE city IS NOT NULL AND city <> ''
      ) AS cities
    FROM merchants m
    ORDER BY m.created_at DESC`
  );

  const rows = (r.rows as Record<string, unknown>[]).map((row) => ({
    ...row,
    is_chain: Number(row.store_count ?? 0) >= 2,
  }));

  return jsonOk({ merchants: rows });
}
