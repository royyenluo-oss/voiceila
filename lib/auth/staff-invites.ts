import type { Pool } from "pg";
import { normalizePhone, isValidCnMobile } from "@/lib/auth/phone-utils";
import { getPhoneAccountUserIdByPhone } from "@/lib/auth/account-link";

export type StaffMemberRow = {
  id: string;
  kind: "owner" | "member" | "invite";
  phone: string;
  roleName: string;
  roleId: string | null;
  permissions: string[];
  pending: boolean;
  isOwner: boolean;
  userId: string | null;
};

export async function createOrUpdateStaffRole(
  pool: Pool,
  merchantId: string,
  roleName: string,
  permissions: string[],
  existingRoleId?: string | null
): Promise<string> {
  const trimmedName = roleName.trim();

  async function updateRolePermissions(roleId: string): Promise<string> {
    await pool.query(
      `UPDATE merchant_roles SET permissions = $3::text[], updated_at = now()
       WHERE id = $1::uuid AND merchant_id = $2::uuid`,
      [roleId, merchantId, permissions]
    );
    return roleId;
  }

  async function findRoleByName(name: string) {
    const r = await pool.query<{ id: string; role_key: string | null }>(
      `SELECT id, role_key FROM merchant_roles WHERE merchant_id = $1::uuid AND name = $2 LIMIT 1`,
      [merchantId, name]
    );
    return r.rows[0] ?? null;
  }

  if (existingRoleId) {
    const existing = await pool.query<{ role_key: string | null; name: string }>(
      `SELECT role_key, name FROM merchant_roles WHERE id = $1::uuid AND merchant_id = $2::uuid`,
      [existingRoleId, merchantId]
    );
    const row = existing.rows[0];
    if (!row) throw new Error("角色不存在");

    if (trimmedName !== row.name) {
      const byName = await findRoleByName(trimmedName);
      if (byName) return updateRolePermissions(byName.id);
      if (row.role_key) throw new Error(`${row.name} 为系统固定角色，不可改名`);
      await pool.query(
        `UPDATE merchant_roles SET name = $3, permissions = $4::text[], updated_at = now()
         WHERE id = $1::uuid AND merchant_id = $2::uuid`,
        [existingRoleId, merchantId, trimmedName, permissions]
      );
      return existingRoleId;
    }

    return updateRolePermissions(existingRoleId);
  }

  const byName = await findRoleByName(trimmedName);
  if (byName) return updateRolePermissions(byName.id);

  const r = await pool.query<{ id: string }>(
    `INSERT INTO merchant_roles (merchant_id, name, permissions, is_system)
     VALUES ($1::uuid, $2, $3::text[], false)
     RETURNING id`,
    [merchantId, trimmedName, permissions]
  );
  const id = r.rows[0]?.id;
  if (!id) throw new Error("无法创建角色");
  return id;
}

export async function assignStaffUserRole(
  pool: Pool,
  merchantId: string,
  userId: string,
  roleId: string
): Promise<void> {
  await pool.query(
    `INSERT INTO merchant_user_roles (user_id, merchant_id, role_id)
     VALUES ($1::uuid, $2::uuid, $3::uuid)
     ON CONFLICT (user_id, merchant_id) DO UPDATE SET role_id = EXCLUDED.role_id`,
    [userId, merchantId, roleId]
  );
}

export async function applyStaffInviteRow(
  pool: Pool,
  invite: {
    id: string;
    merchant_id: string;
    phone: string;
    role_name: string;
    permissions: string[];
    role_id: string | null;
  },
  userId: string
): Promise<void> {
  const roleId = await createOrUpdateStaffRole(
    pool,
    invite.merchant_id,
    invite.role_name,
    invite.permissions ?? [],
    invite.role_id
  );
  await assignStaffUserRole(pool, invite.merchant_id, userId, roleId);
  await pool.query(`DELETE FROM merchant_staff_invites WHERE id = $1::uuid`, [invite.id]);
}

export async function syncStaffInvitesForPhone(pool: Pool, phone: string, userId: string): Promise<void> {
  const p = normalizePhone(phone);
  if (!p) return;
  try {
    const r = await pool.query<{
      id: string;
      merchant_id: string;
      phone: string;
      role_name: string;
      permissions: string[];
      role_id: string | null;
    }>(`SELECT id, merchant_id, phone, role_name, permissions, role_id FROM merchant_staff_invites WHERE phone = $1`, [p]);
    for (const row of r.rows) {
      await applyStaffInviteRow(pool, row, userId);
    }
  } catch {
    /* table may not exist yet */
  }
}

export async function syncStaffInvitesForUser(pool: Pool, userId: string): Promise<void> {
  const r = await pool.query<{ phone: string }>(`SELECT phone FROM phone_accounts WHERE id = $1::uuid LIMIT 1`, [userId]);
  const phone = r.rows[0]?.phone;
  if (phone) await syncStaffInvitesForPhone(pool, phone, userId);
}

export async function listStaffMembers(pool: Pool, merchantId: string, ownerUserId: string): Promise<StaffMemberRow[]> {
  const rows: StaffMemberRow[] = [];

  const ownerPhoneR = await pool.query<{ phone: string }>(
    `SELECT phone FROM phone_accounts WHERE id = $1::uuid LIMIT 1`,
    [ownerUserId]
  );
  const ownerRoleR = await pool.query<{ id: string; name: string; permissions: string[] }>(
    `SELECT id, name, permissions FROM merchant_roles WHERE merchant_id = $1::uuid AND role_key = 'owner' LIMIT 1`,
    [merchantId]
  );
  const ownerRole = ownerRoleR.rows[0];
  const ownerPhone =
    ownerPhoneR.rows[0]?.phone ??
    (await pool.query<{ contact_phone: string }>(`SELECT contact_phone FROM merchants WHERE id = $1::uuid`, [merchantId]))
      .rows[0]?.contact_phone ??
    "";

  rows.push({
    id: `owner:${ownerUserId}`,
    kind: "owner",
    phone: ownerPhone,
    roleName: ownerRole?.name ?? "商户老板",
    roleId: ownerRole?.id ?? null,
    permissions: ownerRole?.permissions ?? [],
    pending: false,
    isOwner: true,
    userId: ownerUserId,
  });

  const membersR = await pool.query<{
    user_id: string;
    role_id: string;
    role_name: string;
    permissions: string[];
    phone: string | null;
  }>(
    `SELECT ur.user_id, r.id AS role_id, r.name AS role_name, r.permissions, pa.phone
     FROM merchant_user_roles ur
     JOIN merchant_roles r ON r.id = ur.role_id
     LEFT JOIN phone_accounts pa ON pa.id = ur.user_id
     WHERE ur.merchant_id = $1::uuid AND ur.user_id <> $2::uuid AND COALESCE(r.role_key, '') <> 'owner'
     ORDER BY ur.assigned_at`,
    [merchantId, ownerUserId]
  );

  for (const m of membersR.rows) {
    rows.push({
      id: `user:${m.user_id}`,
      kind: "member",
      phone: m.phone ?? "—",
      roleName: m.role_name,
      roleId: m.role_id,
      permissions: m.permissions ?? [],
      pending: false,
      isOwner: false,
      userId: m.user_id,
    });
  }

  try {
    const invitesR = await pool.query<{
      id: string;
      phone: string;
      role_name: string;
      permissions: string[];
      role_id: string | null;
    }>(
      `SELECT id, phone, role_name, permissions, role_id FROM merchant_staff_invites WHERE merchant_id = $1::uuid ORDER BY created_at`,
      [merchantId]
    );
    for (const inv of invitesR.rows) {
      rows.push({
        id: `invite:${inv.id}`,
        kind: "invite",
        phone: inv.phone,
        roleName: inv.role_name,
        roleId: inv.role_id,
        permissions: inv.permissions ?? [],
        pending: true,
        isOwner: false,
        userId: null,
      });
    }
  } catch {
    /* invites table missing */
  }

  return rows;
}

export function parseStaffMemberId(raw: string): { kind: "owner" | "member" | "invite"; id: string } | null {
  const m = /^(owner|user|invite):(.+)$/.exec(raw);
  if (!m) return null;
  const kind = m[1] === "user" ? "member" : (m[1] as "owner" | "invite");
  return { kind, id: m[2] };
}

export function validateStaffInput(phone: string, roleName: string, permissions: string[]): string | null {
  const p = normalizePhone(phone);
  if (!isValidCnMobile(p)) return "请输入正确的 11 位中国大陆手机号";
  if (!roleName.trim()) return "角色名称不能为空";
  if (!permissions.length) return "请至少勾选一个菜单权限";
  return null;
}

export async function upsertStaffMember(
  pool: Pool,
  merchantId: string,
  ownerUserId: string,
  phone: string,
  roleName: string,
  permissions: string[]
): Promise<void> {
  const p = normalizePhone(phone);
  const ownerPhoneR = await pool.query<{ phone: string }>(`SELECT phone FROM phone_accounts WHERE id = $1::uuid`, [ownerUserId]);
  const merchantPhoneR = await pool.query<{ contact_phone: string }>(`SELECT contact_phone FROM merchants WHERE id = $1::uuid`, [
    merchantId,
  ]);
  const ownerPhones = new Set(
    [ownerPhoneR.rows[0]?.phone, merchantPhoneR.rows[0]?.contact_phone].filter(Boolean).map((x) => normalizePhone(String(x)))
  );
  if (ownerPhones.has(p)) throw new Error("不能将店铺老板添加为员工");

  const userId = await getPhoneAccountUserIdByPhone(pool, p);
  const roleId = await createOrUpdateStaffRole(pool, merchantId, roleName.trim(), permissions);

  if (userId) {
    if (userId === ownerUserId) throw new Error("该手机号为店铺老板，无需添加");
    await assignStaffUserRole(pool, merchantId, userId, roleId);
    try {
      await pool.query(`DELETE FROM merchant_staff_invites WHERE merchant_id = $1::uuid AND phone = $2`, [merchantId, p]);
    } catch {
      /* ignore */
    }
    return;
  }

  await pool.query(
    `INSERT INTO merchant_staff_invites (merchant_id, phone, role_name, permissions, role_id)
     VALUES ($1::uuid, $2, $3, $4::text[], $5::uuid)
     ON CONFLICT (merchant_id, phone) DO UPDATE SET
       role_name = EXCLUDED.role_name,
       permissions = EXCLUDED.permissions,
       role_id = EXCLUDED.role_id`,
    [merchantId, p, roleName.trim(), permissions, roleId]
  );
}
