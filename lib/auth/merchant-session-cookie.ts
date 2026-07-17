import type { NextRequest, NextResponse } from "next/server";
import { sessionCookieOptions } from "@/lib/auth/cookie-options";
import { createMerchantSessionToken } from "@/lib/auth/merchant-session-token";
import { MERCHANT_ACTIVITY_COOKIE, MERCHANT_COOKIE_MAX_AGE } from "@/lib/auth/session-activity";

export const MERCHANT_SESSION_COOKIE = "voiceila_user_id";

export async function setMerchantSessionCookie(
  res: NextResponse,
  userId: string,
  req?: NextRequest | Request
): Promise<void> {
  const token = await createMerchantSessionToken(userId, MERCHANT_COOKIE_MAX_AGE);
  res.cookies.set(MERCHANT_SESSION_COOKIE, token, {
    ...sessionCookieOptions(req),
    maxAge: MERCHANT_COOKIE_MAX_AGE,
  });
}

export async function refreshMerchantSessionCookie(
  res: NextResponse,
  userId: string,
  req?: NextRequest | Request
): Promise<void> {
  await setMerchantSessionCookie(res, userId, req);
}

export function clearMerchantSessionCookies(res: NextResponse): void {
  res.cookies.set(MERCHANT_SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(MERCHANT_ACTIVITY_COOKIE, "", { path: "/", maxAge: 0 });
}
