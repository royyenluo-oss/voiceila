import type { NextRequest, NextResponse } from "next/server";
import { sessionCookieOptions } from "@/lib/auth/cookie-options";

/** 商户：24 小时内有过操作则保持登录（滑动续期） */
export const MERCHANT_SESSION_MS = 24 * 60 * 60 * 1000;
export const MERCHANT_COOKIE_MAX_AGE = Math.floor(MERCHANT_SESSION_MS / 1000);

/** 管理员：1 小时无操作需重新登录（测试阶段） */
export const ADMIN_IDLE_MS = 60 * 60 * 1000;
export const ADMIN_COOKIE_MAX_AGE = 60 * 60 * 24;

export const MERCHANT_ACTIVITY_COOKIE = "voiceila_merchant_activity";
export const ADMIN_ACTIVITY_COOKIE = "voiceila_admin_activity";

export function getMerchantActivityValid(req: NextRequest): boolean {
  const last = Number(req.cookies.get(MERCHANT_ACTIVITY_COOKIE)?.value ?? "");
  if (!Number.isFinite(last) || last <= 0) return false;
  return Date.now() - last < MERCHANT_SESSION_MS;
}

export function getAdminActivityValid(req: NextRequest): boolean {
  const last = Number(req.cookies.get(ADMIN_ACTIVITY_COOKIE)?.value ?? "");
  if (!Number.isFinite(last) || last <= 0) return false;
  return Date.now() - last < ADMIN_IDLE_MS;
}

export function touchMerchantActivity(res: NextResponse, req?: NextRequest): void {
  const now = String(Date.now());
  res.cookies.set(MERCHANT_ACTIVITY_COOKIE, now, {
    ...sessionCookieOptions(req),
    maxAge: MERCHANT_COOKIE_MAX_AGE,
  });
}

export function touchAdminActivity(res: NextResponse, req?: NextRequest): void {
  const now = String(Date.now());
  res.cookies.set(ADMIN_ACTIVITY_COOKIE, now, {
    ...sessionCookieOptions(req),
    maxAge: ADMIN_COOKIE_MAX_AGE,
  });
}

export function clearMerchantActivity(res: NextResponse): void {
  res.cookies.set(MERCHANT_ACTIVITY_COOKIE, "", { path: "/", maxAge: 0 });
}

export function clearAdminActivity(res: NextResponse): void {
  res.cookies.set(ADMIN_ACTIVITY_COOKIE, "", { path: "/", maxAge: 0 });
}
