import { randomUUID } from "crypto";
import type { Pool } from "pg";
import { resolveCanonicalUserId } from "@/lib/auth/account-link";

export type WechatUserResolve = {
  userId: string;
  isReturningMerchant: boolean;
};

/**
 * 根据微信 openid / unionid 解析登录用户 ID：
 * 1. unionid 已存在 → 同一微信（开放平台 / 公众号 / 小程序）复用账号
 * 2. 商户已绑定 wechat_openid → 使用 owner_user_id
 * 3. wechat_users 已有 openid → 复用 user_id
 * 4. 否则创建新 user_id
 */
export async function resolveWechatUserId(
  pool: Pool,
  openid: string,
  nickname: string,
  unionid?: string
): Promise<WechatUserResolve> {
  const uid = unionid?.trim() || null;

  if (uid) {
    const byUnion = await pool.query<{ user_id: string }>(
      `SELECT user_id FROM wechat_users WHERE unionid = $1 LIMIT 1`,
      [uid]
    );
    if (byUnion.rows[0]) {
      let userId = byUnion.rows[0].user_id;
      await upsertWechatUser(pool, userId, openid, nickname, uid);
      userId = await resolveCanonicalUserId(pool, userId);
      const isReturning = Boolean(await getMerchantByOwnerQuick(pool, userId));
      return { userId, isReturningMerchant: isReturning };
    }
  }

  const merchantR = await pool.query<{ owner_user_id: string }>(
    `SELECT owner_user_id FROM merchants WHERE wechat_openid = $1 LIMIT 1`,
    [openid]
  );
  if (merchantR.rows[0]) {
    let userId = merchantR.rows[0].owner_user_id;
    await upsertWechatUser(pool, userId, openid, nickname, uid);
    userId = await resolveCanonicalUserId(pool, userId);
    return { userId, isReturningMerchant: true };
  }

  const wxR = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM wechat_users WHERE openid = $1 LIMIT 1`,
    [openid]
  );
  if (wxR.rows[0]) {
    let userId = wxR.rows[0].user_id;
    await upsertWechatUser(pool, userId, openid, nickname, uid);
    userId = await resolveCanonicalUserId(pool, userId);
    const isReturning = Boolean(await getMerchantByOwnerQuick(pool, userId));
    return { userId, isReturningMerchant: isReturning };
  }

  const userId = randomUUID();
  await upsertWechatUser(pool, userId, openid, nickname, uid);
  return { userId, isReturningMerchant: false };
}

async function getMerchantByOwnerQuick(pool: Pool, ownerUserId: string): Promise<boolean> {
  const r = await pool.query(`SELECT 1 FROM merchants WHERE owner_user_id = $1::uuid LIMIT 1`, [ownerUserId]);
  return (r.rowCount ?? 0) > 0;
}

async function upsertWechatUser(
  pool: Pool,
  userId: string,
  openid: string,
  nickname: string,
  unionid: string | null
) {
  await pool.query(
    `INSERT INTO wechat_users (user_id, openid, unionid, nickname, login_type, last_login_at)
     VALUES ($1::uuid, $2, $3, $4, 'wechat_scan', now())
     ON CONFLICT (user_id) DO UPDATE SET
       openid = CASE
         WHEN wechat_users.openid IS NULL OR trim(wechat_users.openid) = '' THEN EXCLUDED.openid
         WHEN wechat_users.openid = EXCLUDED.openid THEN wechat_users.openid
         ELSE wechat_users.openid
       END,
       unionid = COALESCE(EXCLUDED.unionid, wechat_users.unionid),
       nickname = EXCLUDED.nickname,
       login_type = EXCLUDED.login_type,
       last_login_at = EXCLUDED.last_login_at`,
    [userId, openid, unionid, nickname]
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

export async function getWechatUnionidForUser(pool: Pool, userId: string): Promise<string | null> {
  try {
    const r = await pool.query<{ unionid: string | null }>(
      `SELECT unionid FROM wechat_users WHERE user_id = $1::uuid LIMIT 1`,
      [userId]
    );
    return r.rows[0]?.unionid?.trim() || null;
  } catch {
    return null;
  }
}

export async function bindMerchantWechatOpenid(pool: Pool, ownerUserId: string, openid: string) {
  await pool.query(
    `UPDATE merchants SET wechat_openid = $2, updated_at = now()
     WHERE owner_user_id = $1::uuid AND (wechat_openid IS NULL OR wechat_openid = '')`,
    [ownerUserId, openid]
  );
}
