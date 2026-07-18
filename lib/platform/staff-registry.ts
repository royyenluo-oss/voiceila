import type { Pool } from "pg";
import { randomInt } from "node:crypto";
import { normalizePhone } from "@/lib/auth/phone-utils";
import { isSuperAdminPhone } from "@/lib/auth/super-admin";
import {
  ensureSuperAdminsInDb,
  getPlatformAdminByPhone,
  type PlatformAdminRole,
  type PlatformAdminRow,
} from "@/lib/platform/admin-registry";
import { parseStaffMenuPermissions, type StaffMenuKey } from "@/lib/staff/menu-permissions";

export type StaffProfileRow = PlatformAdminRow & {
  employee_no: string | null;
  last_login_at: string | null;
  gender: string | null;
  birthday: string | null;
  home_address: string | null;
  id_number: string | null;
  email: string | null;
  photo_url: string | null;
  invite_code: string | null;
  job_title: string | null;
  superior_id: string | null;
  menu_permissions: StaffMenuKey[];
};

export type StaffPickerRow = {
  id: string;
  display_name: string;
  employee_no: string | null;
  phone: string;
};

export type StaffRelationRow = {
  id: string;
  display_name: string;
  employee_no: string | null;
};

function normalizeStaffRow(row: StaffProfileRow & { menu_permissions?: unknown }): StaffProfileRow {
  return {
    ...row,
    menu_permissions: parseStaffMenuPermissions(row.menu_permissions),
  };
}

function inviteCodeChars() {
  return "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
}

export function generateInviteCode(): string {
  const chars = inviteCodeChars();
  let out = "";
  for (let i = 0; i < 8; i += 1) {
    out += chars[randomInt(0, chars.length)];
  }
  return out;
}

async function nextEmployeeNo(pool: Pool): Promise<string> {
  const r = await pool.query<{ n: string }>(
    `SELECT COALESCE(MAX(CAST(NULLIF(regexp_replace(employee_no, '\\D', '', 'g'), '') AS int)), 0) + 1 AS n
     FROM platform_admins WHERE employee_no ~ '^ZH'`
  );
  const n = Number(r.rows[0]?.n ?? 1);
  return `ZH${String(n).padStart(5, "0")}`;
}

async function uniqueInviteCode(pool: Pool): Promise<string> {
  for (let i = 0; i < 20; i += 1) {
    const code = generateInviteCode();
    const exists = await pool.query(`SELECT 1 FROM platform_admins WHERE invite_code = $1 LIMIT 1`, [code]);
    if ((exists.rowCount ?? 0) === 0) return code;
  }
  throw new Error("无法生成唯一邀请码");
}

const STAFF_SELECT = `SELECT id, phone, display_name, role, is_active, activated_at::text, created_at::text, created_by_phone,
  employee_no, last_login_at::text, gender, birthday::text, home_address, id_number, email, photo_url, invite_code,
  job_title, superior_id, menu_permissions
  FROM platform_admins`;

export async function getStaffById(pool: Pool, id: string): Promise<StaffProfileRow | null> {
  const r = await pool.query<StaffProfileRow & { menu_permissions?: unknown }>(
    `${STAFF_SELECT} WHERE id = $1::uuid LIMIT 1`,
    [id]
  );
  const row = r.rows[0];
  return row ? normalizeStaffRow(row) : null;
}

export async function getPlatformAdminByInviteCode(pool: Pool, code: string): Promise<StaffProfileRow | null> {
  const r = await pool.query<StaffProfileRow & { menu_permissions?: unknown }>(
    `${STAFF_SELECT} WHERE invite_code = $1 LIMIT 1`,
    [code.trim().toUpperCase()]
  );
  const row = r.rows[0];
  return row ? normalizeStaffRow(row) : null;
}

export async function getStaffByPhone(pool: Pool, phone: string): Promise<StaffProfileRow | null> {
  const base = await getPlatformAdminByPhone(pool, phone);
  if (!base) return null;
  return getStaffById(pool, base.id);
}

export async function listStaffProfiles(pool: Pool): Promise<StaffProfileRow[]> {
  await ensureSuperAdminsInDb(pool);
  const r = await pool.query<StaffProfileRow & { menu_permissions?: unknown }>(
    `${STAFF_SELECT} ORDER BY role DESC, created_at ASC`
  );
  return r.rows.map(normalizeStaffRow);
}

export async function listStaffPicker(pool: Pool, excludeId?: string): Promise<StaffPickerRow[]> {
  const r = excludeId
    ? await pool.query<StaffPickerRow>(
        `SELECT id, display_name, employee_no, phone FROM platform_admins WHERE is_active = true AND id <> $1::uuid ORDER BY display_name ASC`,
        [excludeId]
      )
    : await pool.query<StaffPickerRow>(
        `SELECT id, display_name, employee_no, phone FROM platform_admins WHERE is_active = true ORDER BY display_name ASC`
      );
  return r.rows;
}

export async function getStaffSubordinates(pool: Pool, managerId: string): Promise<StaffRelationRow[]> {
  const r = await pool.query<StaffRelationRow>(
    `SELECT s.id, s.display_name, s.employee_no
     FROM staff_subordinate_relations r
     JOIN platform_admins s ON s.id = r.subordinate_id
     WHERE r.manager_id = $1::uuid
     ORDER BY s.display_name ASC`,
    [managerId]
  );
  return r.rows;
}

export async function getStaffSuperior(pool: Pool, staffId: string): Promise<StaffRelationRow | null> {
  const r = await pool.query<StaffRelationRow>(
    `SELECT s.id, s.display_name, s.employee_no
     FROM platform_admins me
     JOIN platform_admins s ON s.id = me.superior_id
     WHERE me.id = $1::uuid
     LIMIT 1`,
    [staffId]
  );
  return r.rows[0] ?? null;
}

async function assertValidSuperior(pool: Pool, staffId: string, superiorId: string | null): Promise<void> {
  if (!superiorId) return;
  if (superiorId === staffId) throw new Error("不能将自己设为上级");

  const visited = new Set<string>();
  let current: string | null = superiorId;
  while (current) {
    if (current === staffId) throw new Error("上级关系不能形成循环");
    if (visited.has(current)) break;
    visited.add(current);
    const q: { rows: Array<{ superior_id: string | null }> } = await pool.query(
      `SELECT superior_id FROM platform_admins WHERE id = $1::uuid LIMIT 1`,
      [current]
    );
    current = q.rows[0]?.superior_id ?? null;
  }
}

export async function setStaffSubordinates(pool: Pool, managerId: string, subordinateIds: string[]): Promise<void> {
  const unique = [...new Set(subordinateIds.filter((id) => id && id !== managerId))];
  await pool.query(`DELETE FROM staff_subordinate_relations WHERE manager_id = $1::uuid`, [managerId]);
  for (const sid of unique) {
    await pool.query(
      `INSERT INTO staff_subordinate_relations (manager_id, subordinate_id) VALUES ($1::uuid, $2::uuid)
       ON CONFLICT DO NOTHING`,
      [managerId, sid]
    );
  }
}

export async function touchStaffLastLogin(pool: Pool, phone: string): Promise<void> {
  await pool.query(
    `UPDATE platform_admins SET last_login_at = now(), activated_at = COALESCE(activated_at, now()), updated_at = now()
     WHERE phone = $1`,
    [normalizePhone(phone)]
  );
}

export async function createStaffEmployee(
  pool: Pool,
  input: {
    phone: string;
    displayName: string;
    createdByPhone: string;
    role?: PlatformAdminRole;
    employeeNo?: string;
    gender?: string;
    birthday?: string;
    homeAddress?: string;
    idNumber?: string;
    email?: string;
    jobTitle?: string;
    superiorId?: string | null;
    subordinateIds?: string[];
    menuPermissions?: StaffMenuKey[];
  }
): Promise<StaffProfileRow> {
  const phone = normalizePhone(input.phone);
  const role: PlatformAdminRole = input.role === "super" ? "super" : "regular";
  if (role !== "super" && isSuperAdminPhone(phone)) throw new Error("该手机号为超级管理员保留号");
  const existing = await getPlatformAdminByPhone(pool, phone);
  if (existing) throw new Error("该手机号已存在员工记录");

  let employeeNo = input.employeeNo?.trim() || (await nextEmployeeNo(pool));
  await assertUniqueEmployeeNo(pool, employeeNo);
  const inviteCode = await uniqueInviteCode(pool);
  const menuPermissions =
    role === "super"
      ? parseStaffMenuPermissions(["crm", "merchants", "ai", "employees", "legal", "sms", "map", "payment", "logs", "api-usage"])
      : parseStaffMenuPermissions(input.menuPermissions ?? ["crm"]);

  const r = await pool.query<StaffProfileRow & { menu_permissions?: unknown }>(
    `INSERT INTO platform_admins (
       phone, display_name, role, is_active, created_by_phone, employee_no, invite_code,
       gender, birthday, home_address, id_number, email, job_title, superior_id, menu_permissions
     ) VALUES ($1, $2, $3, true, $4, $5, $6, $7, $8::date, $9, $10, $11, $12, $13::uuid, $14::jsonb)
     RETURNING id, phone, display_name, role, is_active, activated_at::text, created_at::text, created_by_phone,
       employee_no, last_login_at::text, gender, birthday::text, home_address, id_number, email, photo_url, invite_code,
       job_title, superior_id, menu_permissions`,
    [
      phone,
      input.displayName.trim(),
      role,
      input.createdByPhone,
      employeeNo,
      inviteCode,
      input.gender?.trim() || null,
      input.birthday?.trim() || null,
      input.homeAddress?.trim() || null,
      input.idNumber?.trim() || null,
      input.email?.trim() || null,
      input.jobTitle?.trim() || null,
      input.superiorId || null,
      JSON.stringify(menuPermissions),
    ]
  );
  const created = r.rows[0];
  if (!created) throw new Error("创建员工失败");
  const staff = normalizeStaffRow(created);
  if (input.superiorId) await assertValidSuperior(pool, staff.id, input.superiorId);
  if (input.subordinateIds?.length) await setStaffSubordinates(pool, staff.id, input.subordinateIds);
  const fresh = await getStaffById(pool, staff.id);
  if (!fresh) throw new Error("创建员工失败");
  return fresh;
}

export async function assertUniqueEmployeeNo(pool: Pool, employeeNo: string, excludeId?: string): Promise<void> {
  const v = employeeNo.trim();
  if (!v) throw new Error("员工号不能为空");
  const r = await pool.query(
    `SELECT 1 FROM platform_admins WHERE employee_no = $1 AND ($2::uuid IS NULL OR id <> $2::uuid) LIMIT 1`,
    [v, excludeId ?? null]
  );
  if ((r.rowCount ?? 0) > 0) throw new Error("员工号已被占用");
}

export async function updateStaffProfile(
  pool: Pool,
  id: string,
  patch: Partial<{
    display_name: string;
    employee_no: string;
    role: PlatformAdminRole;
    gender: string;
    birthday: string;
    home_address: string;
    id_number: string;
    email: string;
    photo_url: string;
    is_active: boolean;
    job_title: string;
    superior_id: string | null;
    menu_permissions: StaffMenuKey[];
  }>,
  opts?: { subordinateIds?: string[] }
): Promise<StaffProfileRow | null> {
  if (patch.employee_no != null) {
    await assertUniqueEmployeeNo(pool, patch.employee_no, id);
  }
  if (patch.superior_id !== undefined) {
    await assertValidSuperior(pool, id, patch.superior_id);
  }

  let menuJson: string | null = null;
  if (patch.menu_permissions != null) {
    menuJson = JSON.stringify(parseStaffMenuPermissions(patch.menu_permissions));
  }
  if (patch.role === "super") {
    menuJson = JSON.stringify(
      parseStaffMenuPermissions(["crm", "merchants", "ai", "employees", "legal", "sms", "map", "payment", "logs", "api-usage"])
    );
  }

  await pool.query(
    `UPDATE platform_admins SET
       display_name = COALESCE($2, display_name),
       employee_no = COALESCE($3, employee_no),
       role = COALESCE($4, role),
       gender = COALESCE($5, gender),
       birthday = COALESCE($6::date, birthday),
       home_address = COALESCE($7, home_address),
       id_number = COALESCE($8, id_number),
       email = COALESCE($9, email),
       photo_url = COALESCE($10, photo_url),
       is_active = COALESCE($11, is_active),
       job_title = COALESCE($12, job_title),
       superior_id = CASE WHEN $13::boolean THEN $14::uuid ELSE superior_id END,
       menu_permissions = COALESCE($15::jsonb, menu_permissions),
       updated_at = now()
     WHERE id = $1::uuid`,
    [
      id,
      patch.display_name ?? null,
      patch.employee_no ?? null,
      patch.role ?? null,
      patch.gender ?? null,
      patch.birthday || null,
      patch.home_address ?? null,
      patch.id_number ?? null,
      patch.email ?? null,
      patch.photo_url ?? null,
      patch.is_active ?? null,
      patch.job_title ?? null,
      patch.superior_id !== undefined,
      patch.superior_id ?? null,
      menuJson,
    ]
  );

  if (opts?.subordinateIds) {
    await setStaffSubordinates(pool, id, opts.subordinateIds);
  }

  return getStaffById(pool, id);
}

export function staffStatusLabel(row: StaffProfileRow): string {
  if (!row.is_active) return "已停用";
  if (row.last_login_at || row.activated_at) return "在职";
  return "待首次登录";
}

export function buildStaffInviteUrl(origin: string, inviteCode: string): string {
  const base = origin.replace(/\/$/, "");
  return `${base}/login?${"ref"}=${encodeURIComponent(inviteCode)}`;
}

export type CrmMerchantRow = {
  id: string;
  province: string;
  city: string;
  district: string;
  address: string;
  shop_name: string;
  contact_name: string;
  contact_phone: string;
  status: "registering" | "active";
  is_chain: boolean;
  store_count: number;
  referred_staff_id: string | null;
  staff_name: string | null;
  staff_employee_no: string | null;
  created_at: string;
};

function splitAddressParts(full: string): { province: string; city: string; district: string; detail: string } {
  const raw = full.trim();
  if (!raw) return { province: "", city: "", district: "", detail: "" };
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length >= 3) {
    return {
      province: parts[0] ?? "",
      city: parts[1] ?? "",
      district: parts[2] ?? "",
      detail: parts.slice(3).join(" "),
    };
  }
  return { province: "", city: "", district: "", detail: raw };
}

export async function listCrmMerchants(
  pool: Pool,
  opts: { staffId?: string | null; isSuper: boolean }
): Promise<CrmMerchantRow[]> {
  const merchantRows = await queryCrmMerchants(pool, opts);
  const leadRows = await queryCrmReferralLeads(pool, opts);
  const seenPhones = new Set(merchantRows.map((r) => r.contact_phone).filter(Boolean));
  const merged = [...merchantRows];
  for (const lead of leadRows) {
    if (lead.contact_phone && seenPhones.has(lead.contact_phone)) continue;
    merged.push(lead);
  }
  merged.sort((a, b) => (b.created_at > a.created_at ? 1 : -1));
  return merged.slice(0, 500);
}

async function queryCrmMerchants(
  pool: Pool,
  opts: { staffId?: string | null; isSuper: boolean }
): Promise<CrmMerchantRow[]> {
  const params: unknown[] = [];
  let where = "WHERE 1=1";
  if (!opts.isSuper && opts.staffId) {
    params.push(opts.staffId);
    where += ` AND m.referred_staff_id = $${params.length}::uuid`;
  } else if (!opts.isSuper) {
    return [];
  }

  const r = await pool.query<{
    id: string;
    address: string;
    shop_name: string;
    contact_name: string;
    contact_phone: string;
    onboarding_completed: boolean;
    referred_staff_id: string | null;
    staff_name: string | null;
    staff_employee_no: string | null;
    created_at: string;
    store_count: string;
  }>(
    `SELECT m.id, m.address, m.shop_name, m.contact_name, m.contact_phone, m.onboarding_completed,
            m.referred_staff_id, m.created_at::text,
            s.display_name AS staff_name, s.employee_no AS staff_employee_no,
            (SELECT COUNT(*)::text FROM stores st WHERE st.owner_user_id = m.owner_user_id) AS store_count
     FROM merchants m
     LEFT JOIN platform_admins s ON s.id = m.referred_staff_id
     ${where}
     ORDER BY m.created_at DESC
     LIMIT 500`,
    params
  );

  return r.rows.map((row) => {
    const addr = splitAddressParts(row.address ?? "");
    const storeCount = Number(row.store_count) || 0;
    const active = Boolean(row.onboarding_completed) && Boolean(row.shop_name?.trim() && row.address?.trim());
    return {
      id: row.id,
      province: addr.province,
      city: addr.city,
      district: addr.district,
      address: addr.detail || row.address || "",
      shop_name: row.shop_name ?? "",
      contact_name: row.contact_name ?? "",
      contact_phone: row.contact_phone ?? "",
      status: active ? "active" : "registering",
      is_chain: storeCount > 1,
      store_count: storeCount,
      referred_staff_id: row.referred_staff_id,
      staff_name: row.staff_name,
      staff_employee_no: row.staff_employee_no,
      created_at: row.created_at,
    };
  });
}

async function queryCrmReferralLeads(
  pool: Pool,
  opts: { staffId?: string | null; isSuper: boolean }
): Promise<CrmMerchantRow[]> {
  if (!opts.isSuper && !opts.staffId) return [];

  const params: unknown[] = [];
  let where = `WHERE NOT EXISTS (
    SELECT 1 FROM phone_accounts pa
    JOIN merchants m ON m.owner_user_id = pa.id
    WHERE pa.phone = l.phone
  )`;
  if (!opts.isSuper && opts.staffId) {
    params.push(opts.staffId);
    where += ` AND l.staff_id = $${params.length}::uuid`;
  }

  const r = await pool.query<{
    phone: string;
    created_at: string;
    staff_name: string | null;
    staff_employee_no: string | null;
    referred_staff_id: string;
  }>(
    `SELECT l.phone, l.created_at::text, l.staff_id AS referred_staff_id,
            s.display_name AS staff_name, s.employee_no AS staff_employee_no
     FROM staff_referral_leads l
     LEFT JOIN platform_admins s ON s.id = l.staff_id
     ${where}
     ORDER BY l.created_at DESC
     LIMIT 500`,
    params
  );

  return r.rows.map((row) => ({
    id: `lead:${row.phone}`,
    province: "",
    city: "",
    district: "",
    address: "",
    shop_name: "",
    contact_name: "",
    contact_phone: row.phone,
    status: "registering" as const,
    is_chain: false,
    store_count: 0,
    referred_staff_id: row.referred_staff_id,
    staff_name: row.staff_name,
    staff_employee_no: row.staff_employee_no,
    created_at: row.created_at,
  }));
}
