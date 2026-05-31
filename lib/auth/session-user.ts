import type { NextRequest } from "next/server";
import { DEMO_OWNER_USER_ID } from "@/lib/owner-session";
import { getMerchantActivityValid } from "@/lib/auth/session-activity";

const UUID = /^[0-9a-f-]{36}$/i;

export function getSessionUserId(req: NextRequest): string | null {
  const uid = req.cookies.get("voiceila_user_id")?.value ?? "";
  if (!UUID.test(uid)) return null;
  if (!getMerchantActivityValid(req)) return null;
  return uid;
}

export function isLoggedIn(req: NextRequest) {
  return !!getSessionUserId(req);
}
