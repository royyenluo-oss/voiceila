import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isAdminPortalLoggedIn } from "@/lib/auth/admin-session";
import { getUserRoleContext } from "@/lib/auth/rbac";
import { getMerchantByOwner, isMerchantProfileComplete } from "@/lib/merchant/ensure";

export async function GET(req: NextRequest) {
  if (isAdminPortalLoggedIn(req)) {
    return NextResponse.json({
      portal: "admin",
      isAdmin: true,
      profileComplete: true,
      roleName: "超级管理员",
      permissions: ["*"],
    });
  }

  const userId = getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ portal: null, user: null }, { status: 401 });
  }

  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (merchant?.status === "disabled") {
    return NextResponse.json({
      portal: "merchant",
      blocked: true,
      profileComplete: false,
      status: "disabled",
    });
  }

  const roleCtx = await getUserRoleContext(pool, userId);
  return NextResponse.json({
    portal: "merchant",
    isAdmin: false,
    profileComplete: merchant ? isMerchantProfileComplete(merchant) : false,
    merchant,
    roleName: roleCtx?.roleName ?? "商户用户",
    roleKey: roleCtx?.roleKey,
    permissions: roleCtx?.permissions ?? [],
    blocked: false,
  });
}
