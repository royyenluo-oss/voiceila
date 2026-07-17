import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

type Ctx = { params: Promise<{ id: string }> };

async function assertOwner(pool: ReturnType<typeof getPool>, userId: string, merchantId: string) {
  const r = await pool.query(
    `SELECT r.role_key FROM merchant_user_roles ur JOIN merchant_roles r ON r.id = ur.role_id
     WHERE ur.user_id = $1::uuid AND ur.merchant_id = $2::uuid`,
    [userId, merchantId]
  );
  return (r.rows[0] as { role_key?: string } | undefined)?.role_key === "owner";
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant || !(await assertOwner(pool, userId, merchant.id))) return jsonErr("仅商户老板可操作", 403);

  const { id } = await ctx.params;
  const row = await pool.query(`SELECT is_system, role_key FROM merchant_roles WHERE id = $1::uuid AND merchant_id = $2::uuid`, [
    id,
    merchant.id,
  ]);
  if (!row.rows[0]) return jsonErr("角色不存在", 404);
  const meta = row.rows[0] as { is_system: boolean; role_key: string | null };
  if (meta.role_key === "staff") return jsonErr("店员为系统固定角色，不可编辑", 400);

  let body: { name?: string; permissions?: string[] };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const perms = Array.isArray(body.permissions) ? body.permissions.map(String) : null;
  if (meta.role_key !== "owner" && perms && !perms.length) return jsonErr("请至少勾选一个菜单权限");

  const r = await pool.query(
    `UPDATE merchant_roles SET
      name = COALESCE(NULLIF($3,''), name),
      permissions = COALESCE($4::text[], permissions),
      updated_at = now()
    WHERE id = $1::uuid AND merchant_id = $2::uuid
    RETURNING *`,
    [id, merchant.id, String(body.name ?? "").trim(), meta.role_key === "owner" ? null : perms]
  );
  return jsonOk({ role: r.rows[0] });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant || !(await assertOwner(pool, userId, merchant.id))) return jsonErr("仅商户老板可操作", 403);

  const { id } = await ctx.params;
  const row = await pool.query(`SELECT is_system FROM merchant_roles WHERE id = $1::uuid AND merchant_id = $2::uuid`, [
    id,
    merchant.id,
  ]);
  if (!row.rows[0]) return jsonErr("角色不存在", 404);
  if ((row.rows[0] as { is_system: boolean }).is_system) return jsonErr("系统角色不可删除", 400);

  await pool.query(`DELETE FROM merchant_roles WHERE id = $1::uuid`, [id]);
  return jsonOk({});
}
