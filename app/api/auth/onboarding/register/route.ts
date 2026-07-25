import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";
import {
  ensureDefaultStore,
  ensureMerchantForUser,
  getMerchantByOwner,
} from "@/lib/merchant/ensure";
import { attachStoreCookie } from "@/lib/store-session";
import { buildFullAddress } from "@/lib/onboarding/picked-location";
import { applyStaffReferralToMerchant } from "@/lib/auth/staff-referral";
import { isValidIndustryCode } from "@/lib/industry/field-packs";
import { seedInboundFieldDictForStore } from "@/lib/industry/seed-inbound-dict";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: {
    industry?: string;
    shop_name?: string;
    contact_name?: string;
    contact_phone?: string;
    poi_name?: string;
    address?: string;
    address_detail?: string;
    door_number?: string;
    province?: string;
    city?: string;
    district?: string;
    latitude?: number;
    longitude?: number;
  };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const industry = String(body.industry ?? "").trim();
  const shopName = String(body.shop_name ?? "").trim();
  const contactName = String(body.contact_name ?? "").trim();
  const poiName = String(body.poi_name ?? "").trim();
  const addressDetail = String(body.address_detail ?? body.door_number ?? "").trim();
  const province = String(body.province ?? "").trim();
  const city = String(body.city ?? "").trim();
  const district = String(body.district ?? "").trim();
  const addressRaw = String(body.address ?? "").trim();
  const lat = typeof body.latitude === "number" ? body.latitude : null;
  const lng = typeof body.longitude === "number" ? body.longitude : null;

  if (!isValidIndustryCode(industry)) return jsonErr("请选择行业");
  if (!shopName) return jsonErr("请填写店铺名称");
  if (!contactName) return jsonErr("请填写联系人姓名");
  if (!province || !city || !district) return jsonErr("请选择省市区（点击定位）");
  if (!addressDetail) return jsonErr("请填写详细地址");
  if (lat == null || lng == null) return jsonErr("请通过定位选择店铺地址");

  const pool = getPool();
  let phone = String(body.contact_phone ?? "").trim();
  if (!phone) {
    phone = (await getBoundPhoneForUser(pool, userId)) ?? "";
  }
  if (!isValidCnMobile(phone)) return jsonErr("请填写正确的联系手机");

  const fullAddress = addressRaw || buildFullAddress({ province, city, district }, addressDetail);

  await ensureMerchantForUser(pool, userId, normalizePhone(phone));
  await applyStaffReferralToMerchant(pool, userId, normalizePhone(phone));

  await pool.query(
    `UPDATE merchants SET
       industry = $2,
       shop_name = $3,
       contact_name = $4,
       contact_phone = $5,
       address = $6,
       door_number = $7,
       onboarding_completed = true,
       updated_at = now()
     WHERE owner_user_id = $1::uuid`,
    [userId, industry, shopName, contactName, normalizePhone(phone), fullAddress, addressDetail]
  );

  await pool.query(
    `INSERT INTO business_profiles (owner_user_id, shop_name, contact_phone, address, updated_at)
     VALUES ($1::uuid, $2, $3, $4, now())
     ON CONFLICT (owner_user_id) DO UPDATE SET
       shop_name = EXCLUDED.shop_name,
       contact_phone = EXCLUDED.contact_phone,
       address = EXCLUDED.address,
       updated_at = now()`,
    [userId, shopName, normalizePhone(phone), fullAddress]
  );

  await ensureDefaultStore(pool, userId, shopName);
  const merchant = await getMerchantByOwner(pool, userId);
  const storeR = await pool.query<{ id: string }>(
    `SELECT id FROM stores WHERE owner_user_id = $1::uuid ORDER BY created_at LIMIT 1`,
    [userId]
  );
  const storeId = storeR.rows[0]?.id;
  if (storeId) {
    await pool.query(
      `UPDATE stores SET
         name = $2,
         address = $3,
         contact = $4,
         poi_name = $5,
         door_number = $6,
         latitude = $7,
         longitude = $8
       WHERE id = $1::uuid`,
      [storeId, shopName, fullAddress, normalizePhone(phone), poiName || shopName, addressDetail, lat, lng]
    );
    try {
      await seedInboundFieldDictForStore(pool, storeId, industry);
    } catch (e) {
      console.error("[onboarding/register] seed inbound_field_dict failed", e);
    }
  }

  const res = jsonOk({ ok: true, redirect: "/dashboard", storeId });
  if (storeId) attachStoreCookie(res, storeId);
  return res;
}
