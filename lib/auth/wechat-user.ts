import { randomUUID } from "crypto";
import type { Pool } from "pg";
import { resolveCanonicalUserId } from "@/lib/auth/account-link";

export type WechatUserResolve = {
  userId: string;
  isReturningMerchant: boolean;
};

/**
 * 根据微信 openid 解析登录用户 ID：
 * 1. 商户已绑定 wechat_openid → 使用 owner_user_id（老用户，不再弹完善信息）
 * 2. wechat_users 已有 openid → 复用 user_id（首次登录未完成资料）
 * 3. 否则创建新 user_id 并写入 wechat_users.openid
 */
export async function resolveWechatUserId(pool: Pool, openid: string, nickname: string): Promise<WechatUserResolve> {
  const merchantR = await pool.query<{ owner_user_id: string }>(
    `SELECT owner_user_id FROM merchants WHERE wechat_openid = $1 LIMIT 1`,
    [openid]
  );
  if (merchantR.rows[0]) {
    let userId = merchantR.rows[0].owner_user_id;
    await upsertWechatUser(pool, userId, openid, nickname);
    userId = await resolveCanonicalUserId(pool, userId);
    return { userId, isReturningMerchant: true };
  }

  const wxR = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM wechat_users WHERE openid = $1 LIMIT 1`,
    [openid]
  );
  if (wxR.rows[0]) {
    let userId = wxR.rows[0].user_id;
    await upsertWechatUser(pool, userId, openid, nickname);
    userId = await resolveCanonicalUserId(pool, userId);
    const isReturning = Boolean(await getMerchantByOwnerQuick(pool, userId));
    return { userId, isReturningMerchant: isReturning };
  }

  const userId = randomUUID();
  await upsertWechatUser(pool, userId, openid, nickname);
  return { userId, isReturningMerchant: false };
}

async function getMerchantByOwnerQuick(pool: Pool, ownerUserId: string): Promise<boolean> {
  const r = await pool.query(`SELECT 1 FROM merchants WHERE owner_user_id = $1::uuid LIMIT 1`, [ownerUserId]);
  return (r.rowCount ?? 0) > 0;
}

async function upsertWechatUser(pool: Pool, userId: string, openid: string, nickname: string) {
  await pool.query(
    `INSERT INTO wechat_users (user_id, openid, nickname, login_type, last_login_at)
     VALUES ($1::uuid, $2, $3, 'wechat_scan', now())
     ON CONFLICT (user_id) DO UPDATE SET
       openid = COALESCE(EXCLUDED.openid, wechat_users.openid),
       nickname = EXCLUDED.nickname,
       login_type = EXCLUDED.login_type,
       last_login_at = EXCLUDED.last_login_at`,
    [userId, openid, nickname]
  );
}

/** 账号安全页展示：有微信绑定时返回昵称，无绑定返回 null */
export async function getWechatAccountLabel(pool: Pool, userId: string): Promise<string | null> {
  const wxR = await pool.query<{ nickname: string | null; openid: string | null }>(
    `SELECT nickname, openid FROM wechat_users WHERE user_id = $1::uuid LIMIT 1`,
    [userId]
  );
  const wx = wxR.rows[0];
  if (wx?.openid?.trim()) {
    const nick = wx.nickname?.trim();
    return nick || "微信已绑定";
  }
  const mR = await pool.query<{ wechat_openid: string | null }>(
    `SELECT wechat_openid FROM merchants WHERE owner_user_id = $1::uuid LIMIT 1`,
    [userId]
  );
  if (mR.rows[0]?.wechat_openid?.trim()) return "微信已绑定";
  return null;
}

export async function getWechatOpenidForUser(pool: Pool, userId: string): Promise<string | null> {
  const r = await pool.query<{ openid: string | null }>(
    `SELECT openid FROM wechat_users WHERE user_id = $1::uuid LIMIT 1`,
    [userId]
  );
  const openid = r.rows[0]?.openid?.trim();
  return openid || null;
}

export async function bindMerchantWechatOpenid(pool: Pool, ownerUserId: string, openid: string) {
  await pool.query(
    `UPDATE merchants SET wechat_openid = $2, updated_at = now()
     WHERE owner_user_id = $1::uuid AND (wechat_openid IS NULL OR wechat_openid = '')`,
    [ownerUserId, openid]
  );
}
