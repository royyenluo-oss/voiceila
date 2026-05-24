import type { NextRequest } from "next/server";
import { DEMO_OWNER_USER_ID } from "@/lib/owner-session";

const UUID = /^[0-9a-f-]{36}$/i;

export function getSessionUserId(req: NextRequest): string | null {
  if (req.cookies.get("admin_demo_session")?.value === "1") {
    return process.env.VOICEILA_OWNER_USER_ID?.trim() || DEMO_OWNER_USER_ID;
  }
  const uid = req.cookies.get("voiceila_user_id")?.value ?? "";
  return UUID.test(uid) ? uid : null;
}

export function isLoggedIn(req: NextRequest) {
  return !!getSessionUserId(req);
}
