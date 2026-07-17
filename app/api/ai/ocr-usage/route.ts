import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isPlatformAdminFromRequest } from "@/lib/auth/is-admin";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { queryOcrUsageStats } from "@/lib/ai/ocr-usage";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  const admin = await isPlatformAdminFromRequest(req);
  if (!userId && !admin) return jsonErr("未登录", 401);

  const pool = getPool();
  let merchantId: string | null = null;
  if (!admin && userId) {
    const merchant = await getMerchantByOwner(pool, userId);
    merchantId = merchant?.id ?? null;
  }

  const stats = await queryOcrUsageStats(pool, admin ? null : merchantId);
  const total = stats.reduce((sum, s) => sum + s.total, 0);
  return jsonOk({ stats, total, periodDays: 30 });
}
