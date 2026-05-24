import type { NextRequest } from "next/server";

export const ADMIN_SESSION_COOKIE = "voiceila_admin_session";

export function isAdminPortalLoggedIn(req: NextRequest): boolean {
  return req.cookies.get(ADMIN_SESSION_COOKIE)?.value === "1";
}

export function getAdminPortalPhone(req: NextRequest): string | null {
  const p = req.cookies.get("voiceila_admin_phone")?.value ?? "";
  return p || null;
}
