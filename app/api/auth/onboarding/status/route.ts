import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { resolveOnboardingState, resolvePostLoginPath } from "@/lib/auth/onboarding";
import { STORE_COOKIE_KEY } from "@/lib/store-session";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const pool = getPool();
  const state = await resolveOnboardingState(pool, userId);
  const storeCookie = req.cookies.get(STORE_COOKIE_KEY)?.value?.trim();
  return jsonOk({
    ...state,
    path: resolvePostLoginPath(state, Boolean(storeCookie)),
  });
}
