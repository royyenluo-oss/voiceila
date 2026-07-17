import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { OWNER_DEFAULT_PERMISSIONS } from "@/lib/auth/menu-permissions";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant) return jsonErr("商户不存在", 404);

  const r = await pool.query(
    `SELECT id, name, role_key, permissions, is_system FROM merchant_roles WHERE merchant_id = $1::uuid ORDER BY is_system DESC, name`,
    [merchant.id]
  );
  return jsonOk({ roles: r.rows, allPermissions: OWNER_DEFAULT_PERMISSIONS });
}

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant) return jsonErr("商户不存在", 404);

  const ownerCheck = await pool.query(
    `SELECT r.role_key FROM merchant_user_roles ur JOIN merchant_roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1::uuid AND ur.merchant_id = $2::uuid`,
    [userId, merchant.id]
  );
  if ((ownerCheck.rows[0] as { role_key?: string } | undefined)?.role_key !== "owner") {
    return jsonErr("仅商户老板可管理角色", 403);
  }

  let body: { name?: string; permissions?: string[] };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }
  const name = String(body.name ?? "").trim();
  const perms = Array.isArray(body.permissions) ? body.permissions.map(String) : [];
  if (!name) return jsonErr("角色名称不能为空");
  if (!perms.length) return jsonErr("请至少勾选一个菜单权限");

  const r = await pool.query(
    `INSERT INTO merchant_roles (merchant_id, name, permissions, is_system)
     VALUES ($1::uuid, $2, $3::text[], false)
     ON CONFLICT (merchant_id, name) DO NOTHING
     RETURNING *`,
    [merchant.id, name, perms]
  );
  if (!r.rows[0]) return jsonErr("角色名称已存在", 409);
  return jsonOk({ role: r.rows[0] });
}
