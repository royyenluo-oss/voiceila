import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { OWNER_DEFAULT_PERMISSIONS } from "@/lib/auth/menu-permissions";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { listStaffMembers, upsertStaffMember, validateStaffInput } from "@/lib/auth/staff-invites";

async function assertOwner(pool: ReturnType<typeof getPool>, userId: string, merchantId: string) {
  const r = await pool.query(
    `SELECT r.role_key FROM merchant_user_roles ur JOIN merchant_roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1::uuid AND ur.merchant_id = $2::uuid`,
    [userId, merchantId]
  );
  if ((r.rows[0] as { role_key?: string } | undefined)?.role_key === "owner") return true;
  const m = await pool.query(`SELECT 1 FROM merchants WHERE id = $1::uuid AND owner_user_id = $2::uuid`, [merchantId, userId]);
  return (m.rowCount ?? 0) > 0;
}

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant || !(await assertOwner(pool, userId, merchant.id))) return jsonErr("仅商户老板可管理成员", 403);

  const members = await listStaffMembers(pool, merchant.id, merchant.owner_user_id);
  return jsonOk({ members, allPermissions: OWNER_DEFAULT_PERMISSIONS });
}

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant || !(await assertOwner(pool, userId, merchant.id))) return jsonErr("仅商户老板可管理成员", 403);

  let body: { phone?: string; roleName?: string; permissions?: string[] };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const phone = String(body.phone ?? "");
  const roleName = String(body.roleName ?? "").trim();
  const permissions = Array.isArray(body.permissions) ? body.permissions.map(String) : [];
  const err = validateStaffInput(phone, roleName, permissions);
  if (err) return jsonErr(err);

  try {
    await upsertStaffMember(pool, merchant.id, merchant.owner_user_id, phone, roleName, permissions);
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "保存失败");
  }

  const members = await listStaffMembers(pool, merchant.id, merchant.owner_user_id);
  return jsonOk({ members });
}
