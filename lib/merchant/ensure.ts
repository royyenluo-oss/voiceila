import type { Pool } from "pg";
import { seedMerchantRoles } from "@/lib/auth/rbac";

export type MerchantRow = {
  id: string;
  owner_user_id: string;
  shop_name: string;
  contact_name: string;
  contact_phone: string;
  address: string;
  status: string;
  login_count: number;
  wechat_openid?: string | null;
  industry?: string | null;
  door_number?: string | null;
  onboarding_completed?: boolean;
};

export function isMerchantProfileComplete(m: Pick<MerchantRow, "shop_name" | "contact_name" | "contact_phone" | "address">) {
  return Boolean(m.shop_name?.trim() && m.contact_name?.trim() && m.contact_phone?.trim() && m.address?.trim());
}

export function isMerchantOnboardingComplete(
  m: Pick<MerchantRow, "shop_name" | "contact_name" | "contact_phone" | "address" | "onboarding_completed">
) {
  return Boolean(m.onboarding_completed) || isMerchantProfileComplete(m);
}

export type MerchantProfileField = "shop_name" | "contact_name" | "contact_phone" | "address";

export function getMerchantProfileMissing(
  m: Pick<MerchantRow, "shop_name" | "contact_name" | "contact_phone" | "address">
): MerchantProfileField[] {
  const missing: MerchantProfileField[] = [];
  if (!m.shop_name?.trim()) missing.push("shop_name");
  if (!m.contact_name?.trim()) missing.push("contact_name");
  if (!m.contact_phone?.trim()) missing.push("contact_phone");
  if (!m.address?.trim()) missing.push("address");
  return missing;
}

export async function getMerchantByOwner(pool: Pool, ownerUserId: string): Promise<MerchantRow | null> {
  const r = await pool.query(`SELECT * FROM merchants WHERE owner_user_id = $1::uuid LIMIT 1`, [ownerUserId]);
  return (r.rows[0] as MerchantRow) ?? null;
}

/** 店铺老板或已分配角色的员工均可解析到所属商户 */
export async function getMerchantForUser(pool: Pool, userId: string): Promise<MerchantRow | null> {
  const owned = await getMerchantByOwner(pool, userId);
  if (owned) return owned;
  const r = await pool.query(
    `SELECT m.* FROM merchants m
     JOIN merchant_user_roles ur ON ur.merchant_id = m.id AND ur.user_id = $1::uuid
     LIMIT 1`,
    [userId]
  );
  return (r.rows[0] as MerchantRow) ?? null;
}

export async function userHasMerchantMembership(pool: Pool, userId: string): Promise<boolean> {
  if (await getMerchantByOwner(pool, userId)) return true;
  const r = await pool.query(`SELECT 1 FROM merchant_user_roles WHERE user_id = $1::uuid LIMIT 1`, [userId]);
  return (r.rowCount ?? 0) > 0;
}

export async function ensureMerchantContextForLogin(pool: Pool, userId: string, phone?: string): Promise<void> {
  const { syncStaffInvitesForPhone, syncStaffInvitesForUser } = await import("@/lib/auth/staff-invites");
  const { listPendingStaffInvites } = await import("@/lib/auth/onboarding");
  const { normalizePhone } = await import("@/lib/auth/phone-utils");

  const p = phone ? normalizePhone(phone) : null;
  const pendingInvites = p ? await listPendingStaffInvites(pool, p) : [];
  const hasMembership = await userHasMerchantMembership(pool, userId);

  if (pendingInvites.length === 0 || hasMembership) {
    if (phone) await syncStaffInvitesForPhone(pool, phone, userId);
    else await syncStaffInvitesForUser(pool, userId);
  }

  if (hasMembership || (await userHasMerchantMembership(pool, userId))) {
    const m = await getMerchantForUser(pool, userId);
    if (m) await seedMerchantRoles(pool, m.id, m.owner_user_id);
    return;
  }

  /* 新用户不在登录时自动建空商户，由入驻页 /onboarding/register 创建 */
}

export async function ensureMerchantForUser(pool: Pool, ownerUserId: string, phone?: string): Promise<MerchantRow> {
  let m = await getMerchantByOwner(pool, ownerUserId);
  if (m) {
    await seedMerchantRoles(pool, m.id, ownerUserId);
    return m;
  }

  const storeR = await pool.query<{ name: string; address: string | null; contact: string | null }>(
    `SELECT name, address, contact FROM stores WHERE owner_user_id = $1::uuid ORDER BY created_at LIMIT 1`,
    [ownerUserId]
  );
  const store = storeR.rows[0];
  const bpR = await pool.query<{ shop_name: string; contact_phone: string | null; address: string | null }>(
    `SELECT shop_name, contact_phone, address FROM business_profiles WHERE owner_user_id = $1::uuid`,
    [ownerUserId]
  );
  const bp = bpR.rows[0];

  const ins = await pool.query<MerchantRow>(
    `INSERT INTO merchants (owner_user_id, shop_name, contact_name, contact_phone, address)
     VALUES ($1::uuid, $2, $3, $4, $5)
     RETURNING *`,
    [
      ownerUserId,
      bp?.shop_name || store?.name || "",
      store?.contact || "",
      bp?.contact_phone || phone || "",
      bp?.address || store?.address || "",
    ]
  );
  m = ins.rows[0];
  if (!m) throw new Error("创建商户失败");
  if (phone) {
    const { applyStaffReferralToMerchant } = await import("@/lib/auth/staff-referral");
    await applyStaffReferralToMerchant(pool, ownerUserId, phone);
  }
  await seedMerchantRoles(pool, m.id, ownerUserId);
  return m;
}

export async function ensureDefaultStore(pool: Pool, ownerUserId: string, shopName?: string) {
  const r = await pool.query(`SELECT id FROM stores WHERE owner_user_id = $1::uuid LIMIT 1`, [ownerUserId]);
  if (r.rowCount) return;
  await pool.query(
    `INSERT INTO stores (owner_user_id, name, address, contact) VALUES ($1::uuid, $2, '', '')`,
    [ownerUserId, shopName?.trim() || "默认门店"]
  );
}

export async function incrementMerchantLogin(pool: Pool, ownerUserId: string) {
  await pool.query(
    `UPDATE merchants SET login_count = login_count + 1, updated_at = now() WHERE owner_user_id = $1::uuid`,
    [ownerUserId]
  );
}
