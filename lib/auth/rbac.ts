import type { Pool } from "pg";
import { OWNER_DEFAULT_PERMISSIONS, STAFF_PERMISSIONS } from "./menu-permissions";

export type UserRoleContext = {
  merchantId: string;
  roleId: string;
  roleName: string;
  roleKey: string | null;
  permissions: string[];
};

export async function seedMerchantRoles(pool: Pool, merchantId: string, ownerUserId: string) {
  const ownerR = await pool.query<{ id: string }>(
    `INSERT INTO merchant_roles (merchant_id, name, role_key, permissions, is_system)
     VALUES ($1::uuid, '商户老板', 'owner', $2::text[], true)
     ON CONFLICT (merchant_id, name) DO UPDATE SET permissions = EXCLUDED.permissions
     RETURNING id`,
    [merchantId, OWNER_DEFAULT_PERMISSIONS]
  );
  const ownerRoleId = ownerR.rows[0]?.id;
  if (!ownerRoleId) return;

  await pool.query(
    `INSERT INTO merchant_roles (merchant_id, name, role_key, permissions, is_system)
     VALUES ($1::uuid, '店员', 'staff', $2::text[], true)
     ON CONFLICT (merchant_id, name) DO NOTHING`,
    [merchantId, STAFF_PERMISSIONS]
  );

  await pool.query(
    `INSERT INTO merchant_user_roles (user_id, merchant_id, role_id)
     VALUES ($1::uuid, $2::uuid, $3::uuid)
     ON CONFLICT (user_id, merchant_id) DO NOTHING`,
    [ownerUserId, merchantId, ownerRoleId]
  );
}

export async function getUserRoleContext(pool: Pool, userId: string): Promise<UserRoleContext | null> {
  const r = await pool.query(
    `SELECT m.id AS merchant_id, r.id AS role_id, r.name AS role_name, r.role_key, r.permissions
     FROM merchants m
     JOIN merchant_user_roles ur ON ur.merchant_id = m.id AND ur.user_id = $1::uuid
     JOIN merchant_roles r ON r.id = ur.role_id
     WHERE m.owner_user_id = $1::uuid OR ur.user_id = $1::uuid
     LIMIT 1`,
    [userId]
  );
  if (!r.rows[0]) {
    const m = await pool.query<{ id: string }>(`SELECT id FROM merchants WHERE owner_user_id = $1::uuid LIMIT 1`, [userId]);
    if (!m.rows[0]) return null;
    await seedMerchantRoles(pool, m.rows[0].id, userId);
    return getUserRoleContext(pool, userId);
  }
  const row = r.rows[0] as { merchant_id: string; role_id: string; role_name: string; role_key: string | null; permissions: string[] };
  const raw = row.permissions ?? [];
  const permissions = Array.isArray(raw) && raw.length > 0 ? raw.filter(Boolean) : [...OWNER_DEFAULT_PERMISSIONS];
  return {
    merchantId: row.merchant_id,
    roleId: row.role_id,
    roleName: row.role_name,
    roleKey: row.role_key,
    permissions,
  };
}
