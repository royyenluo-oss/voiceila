import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import {
  bindMerchantWechatOpenid,
  getWechatOpenidForUser,
} from "@/lib/auth/wechat-user";
import {
  ensureDefaultStore,
  getMerchantByOwner,
  isMerchantOnboardingComplete,
  isMerchantProfileComplete,
} from "@/lib/merchant/ensure";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant) {
    return jsonOk({ merchant: null, profileComplete: false });
  }
  return jsonOk({
    merchant,
    profileComplete: isMerchantOnboardingComplete(merchant),
  });
}

export async function PUT(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: { shop_name?: string; contact_name?: string; contact_phone?: string; address?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const pool = getPool();
  const cur = await getMerchantByOwner(pool, userId);
  if (!cur) return jsonErr("请先完成店铺入驻", 400);

  const shopName = body.shop_name !== undefined ? String(body.shop_name).trim() : cur.shop_name?.trim() ?? "";
  const contactName =
    body.contact_name !== undefined ? String(body.contact_name).trim() : cur.contact_name?.trim() ?? "";
  const contactPhone =
    body.contact_phone !== undefined ? String(body.contact_phone).trim() : cur.contact_phone?.trim() ?? "";
  const address = body.address !== undefined ? String(body.address).trim() : cur.address?.trim() ?? "";

  if (!shopName || !contactName || !contactPhone || !address) {
    return jsonErr("请补全店铺名称、负责人姓名、联系手机、地址");
  }

  const r = await pool.query(
    `UPDATE merchants SET shop_name = $2, contact_name = $3, contact_phone = $4, address = $5,
       onboarding_completed = true, updated_at = now()
     WHERE owner_user_id = $1::uuid RETURNING *`,
    [userId, shopName, contactName, contactPhone, address]
  );

  await pool.query(
    `INSERT INTO business_profiles (owner_user_id, shop_name, contact_phone, address, updated_at)
     VALUES ($1::uuid, $2, $3, $4, now())
     ON CONFLICT (owner_user_id) DO UPDATE SET
       shop_name = EXCLUDED.shop_name,
       contact_phone = EXCLUDED.contact_phone,
       address = EXCLUDED.address,
       updated_at = now()`,
    [userId, shopName, contactPhone, address]
  );

  const storeR = await pool.query(`SELECT id FROM stores WHERE owner_user_id = $1::uuid ORDER BY created_at LIMIT 1`, [
    userId,
  ]);
  const storeId = storeR.rows[0] ? (storeR.rows[0] as { id: string }).id : null;
  if (storeId) {
    await pool.query(`UPDATE stores SET name = $2, address = $3, contact = $4 WHERE id = $1::uuid`, [
      storeId,
      shopName,
      address,
      contactPhone,
    ]);
  }

  const openid = await getWechatOpenidForUser(pool, userId);
  if (openid) {
    try {
      await bindMerchantWechatOpenid(pool, userId, openid);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/unique|duplicate|23505/i.test(msg)) {
        return jsonErr("该微信账号已绑定其他商户", 409);
      }
    }
  }

  await ensureDefaultStore(pool, userId, shopName);

  const refreshed = await pool.query(`SELECT * FROM merchants WHERE owner_user_id = $1::uuid LIMIT 1`, [userId]);
  const merchant = refreshed.rows[0] ?? r.rows[0];
  return jsonOk({
    merchant,
    profileComplete: isMerchantOnboardingComplete(merchant as Parameters<typeof isMerchantOnboardingComplete>[0]),
  });
}
