import type { Pool } from "pg";
import { normalizePhone } from "@/lib/auth/phone-utils";
import { getPlatformAdminByInviteCode } from "@/lib/platform/staff-registry";

export const STAFF_REF_COOKIE = "voiceila_staff_ref";
export const STAFF_REF_PARAM = "ref";

export function getStaffRefFromSearch(search: string): string | null {
  const code = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get(STAFF_REF_PARAM);
  return code?.trim().toUpperCase() || null;
}

export async function bindStaffReferralLead(
  pool: Pool,
  phone: string,
  inviteCode: string
): Promise<boolean> {
  const code = inviteCode.trim().toUpperCase();
  if (!code) return false;
  const staff = await getPlatformAdminByInviteCode(pool, code);
  if (!staff || !staff.is_active || staff.role === "super") return false;

  await pool.query(
    `INSERT INTO staff_referral_leads (phone, staff_id, invite_code)
     VALUES ($1, $2, $3)
     ON CONFLICT (phone) DO UPDATE SET staff_id = EXCLUDED.staff_id, invite_code = EXCLUDED.invite_code`,
    [normalizePhone(phone), staff.id, code]
  );
  return true;
}

export async function applyStaffReferralToMerchant(pool: Pool, ownerUserId: string, phone: string): Promise<void> {
  const p = normalizePhone(phone);
  const lead = await pool.query<{ staff_id: string }>(
    `SELECT staff_id FROM staff_referral_leads WHERE phone = $1 LIMIT 1`,
    [p]
  );
  const staffId = lead.rows[0]?.staff_id;
  if (!staffId) return;

  await pool.query(
    `UPDATE merchants SET referred_staff_id = COALESCE(referred_staff_id, $2::uuid), updated_at = now()
     WHERE owner_user_id = $1::uuid`,
    [ownerUserId, staffId]
  );
}
