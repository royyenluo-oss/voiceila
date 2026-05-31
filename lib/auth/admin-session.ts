import type { NextRequest } from "next/server";
import { getAdminActivityValid } from "@/lib/auth/session-activity";

export const ADMIN_SESSION_COOKIE = "voiceila_admin_session";
export const ADMIN_PHONE_COOKIE = "voiceila_admin_phone";

export function isAdminPortalLoggedIn(req: NextRequest): boolean {
  if (req.cookies.get(ADMIN_SESSION_COOKIE)?.value !== "1") return false;
  return getAdminActivityValid(req);
}

export function getAdminPhoneFromRequest(req: NextRequest): string | null {
  const p = req.cookies.get(ADMIN_PHONE_COOKIE)?.value?.trim();
  return p || null;
}
