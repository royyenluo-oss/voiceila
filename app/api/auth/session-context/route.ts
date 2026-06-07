import { NextRequest, NextResponse } from "next/server";
import { touchAdminActivity, touchMerchantActivity } from "@/lib/auth/session-activity";
import { getAdminContextFromRequest } from "@/lib/auth/is-admin";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isAdminPortalLoggedIn } from "@/lib/auth/admin-session";
import { getUserRoleContext, seedMerchantRoles } from "@/lib/auth/rbac";
import { OWNER_DEFAULT_PERMISSIONS } from "@/lib/auth/menu-permissions";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";
import { getWechatAccountLabel, getWechatOpenidForUser } from "@/lib/auth/wechat-user";
import {
  getMerchantForUser,
  getMerchantProfileMissing,
  isMerchantProfileComplete,
} from "@/lib/merchant/ensure";

export async function GET(req: NextRequest) {
  if (await isAdminPortalLoggedIn(req)) {
    const ctx = await getAdminContextFromRequest(req);
    const res = NextResponse.json({
      portal: "admin",
      isAdmin: true,
      isSuper: ctx?.isSuper ?? true,
      adminRole: ctx?.role ?? "super",
      adminPhone: ctx?.phone ?? null,
      profileComplete: true,
      roleName: ctx?.role === "super" ? "超级管理员" : "管理员",
      permissions: ctx?.isSuper ? ["*"] : ["merchants", "ai", "sms"],
    });
    touchAdminActivity(res);
    return res;
  }

  const userId = getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ portal: null, user: null }, { status: 401 });
  }

  const pool = getPool();
  const merchant = await getMerchantForUser(pool, userId);
  if (merchant?.status === "disabled") {
    return NextResponse.json({
      portal: "merchant",
      blocked: true,
      profileComplete: false,
      status: "disabled",
    });
  }

  let roleCtx = await getUserRoleContext(pool, userId);
  if (!roleCtx && merchant) {
    await seedMerchantRoles(pool, merchant.id, userId);
    roleCtx = await getUserRoleContext(pool, userId);
  }
  let permissions = roleCtx?.permissions ?? [];
  if (!permissions.length && merchant) {
    permissions = [...OWNER_DEFAULT_PERMISSIONS];
    if (!roleCtx) {
      roleCtx = {
        merchantId: merchant.id,
        roleId: "",
        roleName: "商户老板",
        roleKey: "owner",
        permissions,
      };
    }
  }
  const boundPhone = await getBoundPhoneForUser(pool, userId);
  const wechatOpenid = await getWechatOpenidForUser(pool, userId);
  const wechatAccountLabel = await getWechatAccountLabel(pool, userId);
  const profileMissing = merchant ? getMerchantProfileMissing(merchant) : ["shop_name", "contact_name", "contact_phone", "address"];

  const res = NextResponse.json({
    portal: "merchant",
    isAdmin: false,
    profileComplete: merchant ? isMerchantProfileComplete(merchant) : false,
    profileMissing,
    phoneBound: Boolean(boundPhone),
    boundPhone: boundPhone ?? null,
    wechatAccountLabel: wechatAccountLabel ?? null,
    requirePhoneBind: Boolean(wechatOpenid) && !boundPhone,
    merchant,
    roleName: roleCtx?.roleName ?? (merchant ? "商户老板" : "商户用户"),
    roleKey: roleCtx?.roleKey,
    permissions,
    blocked: false,
  });
  touchMerchantActivity(res);
  return res;
}
