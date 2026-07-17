import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isPlatformAdminFromRequest } from "@/lib/auth/is-admin";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import {
  getMerchantByOwner,
  isMerchantOnboardingComplete,
} from "@/lib/merchant/ensure";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  if (await isPlatformAdminFromRequest(req)) {
    return jsonOk({ isAdmin: true, profileComplete: true, status: "active" });
  }

  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant) {
    return jsonOk({
      isAdmin: false,
      profileComplete: false,
      status: "pending_onboarding",
      merchant: null,
      blocked: false,
    });
  }
  if (merchant.status === "disabled") {
    return jsonOk({ isAdmin: false, profileComplete: false, status: "disabled", blocked: true });
  }
  return jsonOk({
    isAdmin: false,
    profileComplete: isMerchantOnboardingComplete(merchant),
    status: merchant.status,
    merchant,
    blocked: false,
  });
}
