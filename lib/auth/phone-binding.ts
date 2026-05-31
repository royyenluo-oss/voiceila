import type { Pool } from "pg";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";

/** 已验证绑定的手机号：手机验证码登录账号，或微信用户 bound_phone */
export async function getBoundPhoneForUser(pool: Pool, userId: string): Promise<string | null> {
  const phoneR = await pool.query<{ phone: string }>(
    `SELECT phone FROM phone_accounts WHERE id = $1::uuid LIMIT 1`,
    [userId]
  );
  const fromPhoneAccount = phoneR.rows[0]?.phone?.trim();
  if (fromPhoneAccount && isValidCnMobile(fromPhoneAccount)) {
    return normalizePhone(fromPhoneAccount);
  }

  try {
    const wxR = await pool.query<{ bound_phone: string | null }>(
      `SELECT bound_phone FROM wechat_users WHERE user_id = $1::uuid LIMIT 1`,
      [userId]
    );
    const bound = wxR.rows[0]?.bound_phone?.trim();
    if (bound && isValidCnMobile(bound)) return normalizePhone(bound);
  } catch {
    /* bound_phone 列未迁移时忽略 */
  }

  return null;
}

export async function setWechatUserBoundPhone(pool: Pool, userId: string, phone: string) {
  const p = normalizePhone(phone);
  await pool.query(
    `INSERT INTO wechat_users (user_id, bound_phone, login_type, last_login_at)
     VALUES ($1::uuid, $2, 'wechat_scan', now())
     ON CONFLICT (user_id) DO UPDATE SET
       bound_phone = EXCLUDED.bound_phone,
       last_login_at = now()`,
    [userId, p]
  );
}
