import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isAdminPortalLoggedIn } from "@/lib/auth/admin-session";
import { getAdminContextFromRequest } from "@/lib/auth/is-admin";
import { getStaffByPhone } from "@/lib/platform/staff-registry";
import { resolveStaffPhotoUrl } from "@/lib/staff/photo-storage";
import { parseStaffMenuPermissions, staffNavForUser } from "@/lib/staff/menu-permissions";
import { touchAdminActivity, touchMerchantActivity } from "@/lib/auth/session-activity";
import { buildMerchantSessionSnapshot } from "@/lib/auth/session-context-server";

export async function GET(req: NextRequest) {
  if (await isAdminPortalLoggedIn(req)) {
    const ctx = await getAdminContextFromRequest(req);
    const pool = getPool();
    const staff = ctx?.phone ? await getStaffByPhone(pool, ctx.phone) : null;
    const isSuper = ctx?.isSuper ?? true;
    const menuPermissions = isSuper
      ? parseStaffMenuPermissions(["crm", "merchants", "ai", "employees", "legal", "sms", "map", "payment", "logs", "api-usage"])
      : parseStaffMenuPermissions(staff?.menu_permissions ?? ["crm"]);
    const res = NextResponse.json({
      portal: "admin",
      isAdmin: true,
      isSuper,
      adminRole: ctx?.role ?? "super",
      adminPhone: ctx?.phone ?? null,
      adminStaffId: staff?.id ?? null,
      adminDisplayName: staff?.display_name?.trim() || ctx?.phone || null,
      adminPhotoUrl: resolveStaffPhotoUrl(staff?.photo_url),
      staffMenuPermissions: menuPermissions,
      staffNavItems: staffNavForUser({ isSuper, menuPermissions }).map((i) => ({
        key: i.key,
        href: i.href,
        label: i.label,
      })),
      profileComplete: true,
      roleName: ctx?.role === "super" ? "超级管理员" : "员工",
      permissions: ctx?.isSuper ? ["*"] : ["merchants", "ai", "sms"],
    });
    touchAdminActivity(res);
    return res;
  }

  const userId = await getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ portal: null, user: null }, { status: 401 });
  }

  const snapshot = await buildMerchantSessionSnapshot(userId);
  const res = NextResponse.json(snapshot);
  await touchMerchantActivity(res, userId, req);
  return res;
}
