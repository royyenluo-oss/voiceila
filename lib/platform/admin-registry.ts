import type { Pool } from "pg";
import { normalizePhone } from "@/lib/auth/phone-utils";
import { getSuperAdminPhones, isSuperAdminPhone } from "@/lib/auth/super-admin";

export type PlatformAdminRole = "super" | "regular";

export type PlatformAdminRow = {
  id: string;
  phone: string;
  display_name: string;
  role: PlatformAdminRole;
  is_active: boolean;
  activated_at: string | null;
  created_at: string;
  created_by_phone: string | null;
};

export async function ensureSuperAdminsInDb(pool: Pool): Promise<void> {
  for (const phone of getSuperAdminPhones()) {
    await pool.query(
      `INSERT INTO platform_admins (phone, display_name, role, is_active, activated_at)
       VALUES ($1, '超级管理员', 'super', true, now())
       ON CONFLICT (phone) DO UPDATE SET role = 'super', is_active = true`,
      [phone]
    );
  }
}

export async function getPlatformAdminByPhone(pool: Pool, phone: string): Promise<PlatformAdminRow | null> {
  const p = normalizePhone(phone);
  if (isSuperAdminPhone(p)) {
    await ensureSuperAdminsInDb(pool);
  }
  const r = await pool.query<PlatformAdminRow>(
    `SELECT id, phone, display_name, role, is_active, activated_at::text, created_at::text, created_by_phone
     FROM platform_admins WHERE phone = $1 LIMIT 1`,
    [p]
  );
  return r.rows[0] ?? null;
}

export async function listPlatformAdmins(pool: Pool): Promise<PlatformAdminRow[]> {
  await ensureSuperAdminsInDb(pool);
  const r = await pool.query<PlatformAdminRow>(
    `SELECT id, phone, display_name, role, is_active, activated_at::text, created_at::text, created_by_phone
     FROM platform_admins ORDER BY role DESC, created_at ASC`
  );
  return r.rows;
}

export async function createRegularPlatformAdmin(
  pool: Pool,
  input: { phone: string; displayName: string; createdByPhone: string }
): Promise<PlatformAdminRow> {
  const phone = normalizePhone(input.phone);
  if (isSuperAdminPhone(phone)) {
    throw new Error("该手机号为超级管理员保留号，不能添加为普通管理员");
  }
  const existing = await getPlatformAdminByPhone(pool, phone);
  if (existing) throw new Error("该手机号已存在管理员记录");

  const r = await pool.query<PlatformAdminRow>(
    `INSERT INTO platform_admins (phone, display_name, role, is_active, created_by_phone)
     VALUES ($1, $2, 'regular', true, $3)
     RETURNING id, phone, display_name, role, is_active, activated_at::text, created_at::text, created_by_phone`,
    [phone, input.displayName.trim(), input.createdByPhone]
  );
  return r.rows[0]!;
}

export async function activatePlatformAdminOnLogin(pool: Pool, phone: string): Promise<void> {
  await pool.query(
    `UPDATE platform_admins SET activated_at = COALESCE(activated_at, now()), updated_at = now()
     WHERE phone = $1 AND is_active = true`,
    [normalizePhone(phone)]
  );
}

export async function isPlatformAdminPhone(pool: Pool, phone: string): Promise<boolean> {
  const row = await getPlatformAdminByPhone(pool, phone);
  return Boolean(row?.is_active);
}
