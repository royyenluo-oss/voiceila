import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import {
  assignStaffUserRole,
  createOrUpdateStaffRole,
  listStaffMembers,
  parseStaffMemberId,
} from "@/lib/auth/staff-invites";
import { normalizePhone } from "@/lib/auth/phone-utils";

type Ctx = { params: Promise<{ id: string }> };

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

export async function PUT(req: NextRequest, ctx: Ctx) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant || !(await assertOwner(pool, userId, merchant.id))) return jsonErr("仅商户老板可管理成员", 403);

  const { id: rawId } = await ctx.params;
  const parsed = parseStaffMemberId(decodeURIComponent(rawId));
  if (!parsed || parsed.kind === "owner") return jsonErr("无法编辑该账号", 400);

  let body: { phone?: string; roleName?: string; permissions?: string[] };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const roleName = String(body.roleName ?? "").trim();
  const permissions = Array.isArray(body.permissions) ? body.permissions.map(String) : [];
  if (!roleName) return jsonErr("角色名称不能为空");
  if (!permissions.length) return jsonErr("请至少勾选一个菜单权限");
  const phone = body.phone ? normalizePhone(String(body.phone)) : null;
  if (phone && !/^1[3-9]\d{9}$/.test(phone)) return jsonErr("请输入正确的 11 位中国大陆手机号");

  if (parsed.kind === "invite") {
    const row = await pool.query<{ role_id: string | null }>(
      `SELECT role_id FROM merchant_staff_invites WHERE id = $1::uuid AND merchant_id = $2::uuid`,
      [parsed.id, merchant.id]
    );
    if (!row.rows[0]) return jsonErr("邀请不存在", 404);
    const roleId = await createOrUpdateStaffRole(pool, merchant.id, roleName, permissions, row.rows[0].role_id);
    await pool.query(
      `UPDATE merchant_staff_invites SET
        phone = COALESCE($3, phone),
        role_name = $4,
        permissions = $5::text[],
        role_id = $6::uuid
       WHERE id = $1::uuid AND merchant_id = $2::uuid`,
      [parsed.id, merchant.id, phone, roleName, permissions, roleId]
    );
  } else {
    const ur = await pool.query<{ role_id: string }>(
      `SELECT ur.role_id FROM merchant_user_roles ur
       JOIN merchant_roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1::uuid AND ur.merchant_id = $2::uuid AND COALESCE(r.role_key, '') <> 'owner'`,
      [parsed.id, merchant.id]
    );
    if (!ur.rows[0]) return jsonErr("成员不存在", 404);
    const roleId = await createOrUpdateStaffRole(pool, merchant.id, roleName, permissions, ur.rows[0].role_id);
    await assignStaffUserRole(pool, merchant.id, parsed.id, roleId);
  }

  const members = await listStaffMembers(pool, merchant.id, merchant.owner_user_id);
  return jsonOk({ members });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant || !(await assertOwner(pool, userId, merchant.id))) return jsonErr("仅商户老板可管理成员", 403);

  const { id: rawId } = await ctx.params;
  const parsed = parseStaffMemberId(decodeURIComponent(rawId));
  if (!parsed) return jsonErr("无效 ID", 400);
  if (parsed.kind === "owner") return jsonErr("不能删除店铺老板", 400);

  if (parsed.kind === "invite") {
    await pool.query(`DELETE FROM merchant_staff_invites WHERE id = $1::uuid AND merchant_id = $2::uuid`, [
      parsed.id,
      merchant.id,
    ]);
  } else {
    const ur = await pool.query<{ role_id: string }>(
      `SELECT ur.role_id FROM merchant_user_roles ur
       JOIN merchant_roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1::uuid AND ur.merchant_id = $2::uuid AND COALESCE(r.role_key, '') <> 'owner'`,
      [parsed.id, merchant.id]
    );
    if (!ur.rows[0]) return jsonErr("成员不存在", 404);
    await pool.query(`DELETE FROM merchant_user_roles WHERE user_id = $1::uuid AND merchant_id = $2::uuid`, [
      parsed.id,
      merchant.id,
    ]);
    const used = await pool.query(`SELECT 1 FROM merchant_user_roles WHERE role_id = $1::uuid LIMIT 1`, [ur.rows[0].role_id]);
    if (!used.rowCount) {
      await pool.query(`DELETE FROM merchant_roles WHERE id = $1::uuid AND merchant_id = $2::uuid AND is_system = false`, [
        ur.rows[0].role_id,
        merchant.id,
      ]);
    }
  }

  const members = await listStaffMembers(pool, merchant.id, merchant.owner_user_id);
  return jsonOk({ members });
}
