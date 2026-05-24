import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import {
  ensureMerchantForUser,
  getMerchantByOwner,
  isMerchantProfileComplete,
} from "@/lib/merchant/ensure";

export async function GET(req: NextRequest) {
  const userId = getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = (await getMerchantByOwner(pool, userId)) ?? (await ensureMerchantForUser(pool, userId));
  return jsonOk({
    merchant,
    profileComplete: isMerchantProfileComplete(merchant),
  });
}

export async function PUT(req: NextRequest) {
  const userId = getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: { shop_name?: string; contact_name?: string; contact_phone?: string; address?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const shopName = String(body.shop_name ?? "").trim();
  const contactName = String(body.contact_name ?? "").trim();
  const contactPhone = String(body.contact_phone ?? "").trim();
  const address = String(body.address ?? "").trim();

  if (!shopName || !contactName || !contactPhone || !address) {
    return jsonErr("店铺名称、负责人姓名、联系手机、地址均为必填");
  }

  const pool = getPool();
  await ensureMerchantForUser(pool, userId);

  const r = await pool.query(
    `UPDATE merchants SET shop_name = $2, contact_name = $3, contact_phone = $4, address = $5, updated_at = now()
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

  const merchant = r.rows[0];
  return jsonOk({ merchant, profileComplete: isMerchantProfileComplete(merchant as Parameters<typeof isMerchantProfileComplete>[0]) });
}
