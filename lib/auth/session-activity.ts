import type { NextRequest, NextResponse } from "next/server";
import { sessionCookieOptions } from "@/lib/auth/cookie-options";
import { refreshMerchantSessionCookie } from "@/lib/auth/merchant-session-cookie";

/** 商户：24 小时内有过操作则保持登录（滑动续期，写入签名 Cookie） */
export const MERCHANT_SESSION_MS = 24 * 60 * 60 * 1000;
export const MERCHANT_COOKIE_MAX_AGE = Math.floor(MERCHANT_SESSION_MS / 1000);

/** 调试：VOICEILA_ADMIN_SESSION_PERMANENT=1 时跳过空闲退出，Cookie/令牌 365 天 */
export function isAdminSessionPermanent(): boolean {
  const v = process.env.VOICEILA_ADMIN_SESSION_PERMANENT?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/** 管理员空闲超时（永久模式下不生效） */
export const ADMIN_IDLE_MS = 60 * 60 * 1000;

/** 管理员会话 Cookie / HMAC 令牌有效期（秒） */
export const ADMIN_COOKIE_MAX_AGE = isAdminSessionPermanent()
  ? 60 * 60 * 24 * 365
  : 60 * 60 * 24;

/** @deprecated 旧版滑动续期 Cookie，仅用于清理；新会话已合并进签名 voiceila_user_id */
export const MERCHANT_ACTIVITY_COOKIE = "voiceila_merchant_activity";
export const ADMIN_ACTIVITY_COOKIE = "voiceila_admin_activity";

export async function touchMerchantActivity(
  res: NextResponse,
  userId: string,
  req?: NextRequest
): Promise<void> {
  await refreshMerchantSessionCookie(res, userId, req);
}

export function getAdminActivityValid(req: NextRequest): boolean {
  if (isAdminSessionPermanent()) return true;
  const last = Number(req.cookies.get(ADMIN_ACTIVITY_COOKIE)?.value ?? "");
  if (!Number.isFinite(last) || last <= 0) return false;
  return Date.now() - last < ADMIN_IDLE_MS;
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
