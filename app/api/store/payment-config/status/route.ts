import { NextRequest } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getStorePaymentConfig, toPublicStorePaymentConfig } from "@/lib/store-payment-config";

export async function GET(req: NextRequest) {
  const userId = getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const storeId = req.nextUrl.searchParams.get("storeId")?.trim() ?? "";
  if (!storeId) return jsonErr("缺少 storeId");

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "无权访问", 403);
  }

  const cfg = await getStorePaymentConfig(pool, storeId);
  const pub = toPublicStorePaymentConfig(cfg, storeId);
  return jsonOk({
    wechatMicropayActive: pub.wechatMicropayActive,
    wechatConfigured: pub.wechatConfigured,
  });
}
