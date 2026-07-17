import { createMerchantSessionToken } from "@/lib/auth/merchant-session-token";
import { MERCHANT_COOKIE_MAX_AGE } from "@/lib/auth/session-activity";

export async function merchantSessionCookie(userId: string): Promise<string> {
  const token = await createMerchantSessionToken(userId, MERCHANT_COOKIE_MAX_AGE);
  return `voiceila_user_id=${token}`;
}

export function jsonRequest(
  url: string,
  init: RequestInit & { cookie?: string } = {}
): Request {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set("cookie", init.cookie);
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return new Request(url, { ...init, headers });
}
