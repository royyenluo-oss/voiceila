import type { NextRequest } from "next/server";
import { parseMerchantSessionToken } from "@/lib/auth/merchant-session-token";

export async function getSessionUserId(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get("voiceila_user_id")?.value ?? "";
  if (!token.trim()) return null;
  const parsed = await parseMerchantSessionToken(token);
  return parsed?.userId ?? null;
}

export async function isLoggedIn(req: NextRequest): Promise<boolean> {
  return !!(await getSessionUserId(req));
}
