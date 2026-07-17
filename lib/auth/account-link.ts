import type { Pool } from "pg";
import { normalizePhone } from "@/lib/auth/phone-utils";
import { getWechatOpenidForUser, getWechatUnionidForUser } from "@/lib/auth/wechat-user";

/** 手机号对应的主账号 ID（phone_accounts） */
export async function ensurePhoneAccountUserId(pool: Pool, phone: string): Promise<string> {
  const p = normalizePhone(phone);
  const r = await pool.query<{ id: string }>(
    `INSERT INTO phone_accounts (phone, last_login_at)
     VALUES ($1, now())
     ON CONFLICT (phone) DO UPDATE SET last_login_at = now()
     RETURNING id`,
    [p]
  );
  const id = r.rows[0]?.id;
  if (!id) throw new Error("无法创建手机号账号");
  return id;
}

export async function getPhoneAccountUserIdByPhone(pool: Pool, phone: string): Promise<string | null> {
  const r = await pool.query<{ id: string }>(
    `SELECT id FROM phone_accounts WHERE phone = $1 LIMIT 1`,
    [normalizePhone(phone)]
  );
  return r.rows[0]?.id ?? null;
}

/** 该手机号是否已绑定其他微信 openid（非同一人） */
export async function findOpenidBoundToPhone(
  pool: Pool,
  phone: string,
  exceptOpenid?: string | null
): Promise<string | null> {
  try {
    const r = await pool.query<{ openid: string }>(
      `SELECT openid FROM wechat_users
       WHERE bound_phone = $1 AND openid IS NOT NULL AND trim(openid) <> ''
       ${exceptOpenid ? "AND openid <> $2" : ""}
       LIMIT 1`,
      exceptOpenid ? [normalizePhone(phone), exceptOpenid] : [normalizePhone(phone)]
    );
    return r.rows[0]?.openid?.trim() || null;
  } catch {
    return null;
  }
}

async function getUnionidByOpenid(pool: Pool, openid: string): Promise<string | null> {
  try {
    const r = await pool.query<{ unionid: string | null }>(
      `SELECT unionid FROM wechat_users WHERE openid = $1 LIMIT 1`,
      [openid]
    );
    return r.rows[0]?.unionid?.trim() || null;
  } catch {
    return null;
  }
}

/** 开放平台 / 公众号 / 小程序 openid 不同但为同一微信（unionid 一致或已合并到同一 canonical） */
export async function isSameWechatIdentity(
  pool: Pool,
  openidA: string,
  openidB: string
): Promise<boolean> {
  if (!openidA || !openidB) return false;
  if (openidA === openidB) return true;

  const [unionA, unionB] = await Promise.all([
    getUnionidByOpenid(pool, openidA),
    getUnionidByOpenid(pool, openidB),
  ]);
  if (unionA && unionB && unionA === unionB) return true;

  const rows = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM wechat_users WHERE openid = ANY($1::text[])`,
    [[openidA, openidB]]
  );
  const userIds = [...new Set(rows.rows.map((r) => r.user_id))];
  if (userIds.length === 1) return true;
  if (userIds.length === 2) {
    const canonical = await Promise.all(
      userIds.map((id) => resolveCanonicalUserId(pool, id))
    );
    return canonical[0] === canonical[1];
  }
  return false;
}

async function isOpenidOwnedByCanonicalUser(
  pool: Pool,
  openid: string,
  canonicalUserId: string
): Promise<boolean> {
  const r = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM wechat_users WHERE openid = $1 LIMIT 1`,
    [openid]
  );
  const owner = r.rows[0]?.user_id;
  if (!owner) return false;
  const canonical = await resolveCanonicalUserId(pool, owner);
  return canonical === canonicalUserId;
}

/** 将 from 用户下的商户/门店/微信资料合并到 to（canonical） */
export async function mergeUserIntoCanonical(pool: Pool, fromUserId: string, toUserId: string): Promise<void> {
  if (fromUserId === toUserId) return;

  const toMerchant = await pool.query<{ id: string }>(
    `SELECT id FROM merchants WHERE owner_user_id = $1::uuid LIMIT 1`,
    [toUserId]
  );
  const fromMerchant = await pool.query<{ id: string; wechat_openid: string | null }>(
    `SELECT id, wechat_openid FROM merchants WHERE owner_user_id = $1::uuid LIMIT 1`,
    [fromUserId]
  );

  if (!toMerchant.rows[0] && fromMerchant.rows[0]) {
    await pool.query(`UPDATE merchants SET owner_user_id = $1::uuid WHERE owner_user_id = $2::uuid`, [
      toUserId,
      fromUserId,
    ]);
  } else if (toMerchant.rows[0] && fromMerchant.rows[0]) {
    await pool.query(`UPDATE stores SET owner_user_id = $1::uuid WHERE owner_user_id = $2::uuid`, [
      toUserId,
      fromUserId,
    ]);
  } else {
    await pool.query(`UPDATE stores SET owner_user_id = $1::uuid WHERE owner_user_id = $2::uuid`, [
      toUserId,
      fromUserId,
    ]);
  }

  await pool.query(
    `UPDATE business_profiles SET owner_user_id = $1::uuid
     WHERE owner_user_id = $2::uuid
       AND NOT EXISTS (SELECT 1 FROM business_profiles WHERE owner_user_id = $1::uuid)`,
    [toUserId, fromUserId]
  );

  const fromWx = await pool.query<{ openid: string | null; nickname: string | null }>(
    `SELECT openid, nickname FROM wechat_users WHERE user_id = $1::uuid LIMIT 1`,
    [fromUserId]
  );
  const toWx = await pool.query(`SELECT user_id FROM wechat_users WHERE user_id = $1::uuid LIMIT 1`, [toUserId]);
  const openid = fromWx.rows[0]?.openid?.trim();
  const nickname = fromWx.rows[0]?.nickname?.trim();

  if (openid) {
    if (!toWx.rowCount) {
      await pool.query(`UPDATE wechat_users SET user_id = $1::uuid WHERE user_id = $2::uuid`, [toUserId, fromUserId]);
    } else {
      await pool.query(
        `UPDATE wechat_users SET
           openid = COALESCE(NULLIF(trim(openid), ''), $2),
           nickname = COALESCE(NULLIF(trim(nickname), ''), $3)
         WHERE user_id = $1::uuid`,
        [toUserId, openid, nickname || "微信用户"]
      );
      await pool.query(`DELETE FROM wechat_users WHERE user_id = $1::uuid`, [fromUserId]);
    }
    await pool.query(
      `UPDATE merchants SET wechat_openid = $2, updated_at = now()
       WHERE owner_user_id = $1::uuid AND (wechat_openid IS NULL OR wechat_openid = '')`,
      [toUserId, openid]
    );
  }

  await pool.query(`DELETE FROM phone_accounts WHERE id = $1::uuid AND id <> $2::uuid`, [fromUserId, toUserId]);
}

/**
 * 微信会话用户绑定手机号：以 phone_accounts 为唯一主账号，合并重复用户。
 * 一手机号仅允许绑定一个微信 openid。
 */
export async function linkSessionUserToPhone(
  pool: Pool,
  sessionUserId: string,
  phone: string
): Promise<{ canonicalUserId: string; merged: boolean }> {
  const p = normalizePhone(phone);
  const openid = await getWechatOpenidForUser(pool, sessionUserId);
  const sessionUnionid = await getWechatUnionidForUser(pool, sessionUserId);

  const canonicalUserId = await ensurePhoneAccountUserId(pool, p);

  if (openid) {
    const otherOpenid = await findOpenidBoundToPhone(pool, p, openid);
    if (otherOpenid) {
      const ownedByPhoneAccount = await isOpenidOwnedByCanonicalUser(pool, otherOpenid, canonicalUserId);
      const samePerson =
        ownedByPhoneAccount || (await isSameWechatIdentity(pool, openid, otherOpenid));
      if (!samePerson) {
        throw new Error("该手机号已绑定其他微信账号，请使用原微信登录或联系管理员");
      }
    }
  }

  let merged = false;
  if (sessionUserId !== canonicalUserId) {
    await mergeUserIntoCanonical(pool, sessionUserId, canonicalUserId);
    merged = true;
  }

  const wxByPhone = await pool.query<{ user_id: string }>(
    `SELECT user_id FROM wechat_users WHERE bound_phone = $1 AND user_id <> $2::uuid LIMIT 1`,
    [p, canonicalUserId]
  );
  if (wxByPhone.rows[0]) {
    await mergeUserIntoCanonical(pool, wxByPhone.rows[0].user_id, canonicalUserId);
    merged = true;
  }

  await pool.query(
    `INSERT INTO wechat_users (user_id, openid, unionid, bound_phone, login_type, last_login_at)
     VALUES ($1::uuid, $2, $3, $4, 'wechat_scan', now())
     ON CONFLICT (user_id) DO UPDATE SET
       bound_phone = EXCLUDED.bound_phone,
       unionid = COALESCE(EXCLUDED.unionid, wechat_users.unionid),
       openid = COALESCE(NULLIF(trim(EXCLUDED.openid), ''), wechat_users.openid),
       last_login_at = now()`,
    [canonicalUserId, openid, sessionUnionid, p]
  );

  return { canonicalUserId, merged };
}

/** 若当前 user 是微信临时 ID 但已绑手机，则解析为 phone_accounts 主 ID */
export async function resolveCanonicalUserId(pool: Pool, userId: string): Promise<string> {
  const pa = await pool.query<{ phone: string }>(
    `SELECT phone FROM phone_accounts WHERE id = $1::uuid LIMIT 1`,
    [userId]
  );
  if (pa.rows[0]?.phone) return userId;

  try {
    const wx = await pool.query<{ bound_phone: string | null }>(
      `SELECT bound_phone FROM wechat_users WHERE user_id = $1::uuid LIMIT 1`,
      [userId]
    );
    const phone = wx.rows[0]?.bound_phone?.trim();
    if (!phone) return userId;

    const canonical = await ensurePhoneAccountUserId(pool, phone);
    if (canonical !== userId) {
      await mergeUserIntoCanonical(pool, userId, canonical);
    }
    return canonical;
  } catch {
    return userId;
  }
}

/** 短信登录后：把同手机号的微信用户合并到主账号 */
export async function syncWechatUsersForPhoneLogin(pool: Pool, phone: string, canonicalUserId: string): Promise<void> {
  const p = normalizePhone(phone);
  try {
    const r = await pool.query<{ user_id: string }>(
      `SELECT user_id FROM wechat_users WHERE bound_phone = $1 AND user_id <> $2::uuid`,
      [p, canonicalUserId]
    );
    for (const row of r.rows) {
      await mergeUserIntoCanonical(pool, row.user_id, canonicalUserId);
    }
    await pool.query(
      `UPDATE wechat_users SET bound_phone = $2, last_login_at = now() WHERE user_id = $1::uuid`,
      [canonicalUserId, p]
    );
  } catch {
    /* bound_phone 未迁移 */
  }
}
