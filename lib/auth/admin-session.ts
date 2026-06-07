import type { NextRequest } from "next/server";
import { getAdminActivityValid } from "@/lib/auth/session-activity";
import { parseAdminSessionToken } from "@/lib/auth/admin-session-token";

export const ADMIN_SESSION_COOKIE = "voiceila_admin_session";
/** 仅用于 UI 展示，鉴权以签名 session 为准 */
export const ADMIN_PHONE_COOKIE = "voiceila_admin_phone";

export async function getVerifiedAdminPhone(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(ADMIN_SESSION_COOKIE)?.value?.trim();
  if (!token || token === "1") return null;
  return (await parseAdminSessionToken(token))?.phone ?? null;
}

export async function isAdminPortalLoggedIn(req: NextRequest): Promise<boolean> {
  if (!(await getVerifiedAdminPhone(req))) return false;
  return getAdminActivityValid(req);
}

export async function getAdminPhoneFromRequest(req: NextRequest): Promise<string | null> {
  return getVerifiedAdminPhone(req);
}
