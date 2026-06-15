import { NextRequest } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { queryWechatPaymentStatus } from "@/lib/wechat-pay/micropay-service";

export async function GET(req: NextRequest) {
  const userId = getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const storeId = req.nextUrl.searchParams.get("storeId")?.trim() ?? "";
  const paymentId = req.nextUrl.searchParams.get("paymentId")?.trim() ?? "";
  if (!storeId || !paymentId) return jsonErr("缺少 storeId 或 paymentId");

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
    const result = await queryWechatPaymentStatus(pool, { paymentId, storeId });
    if (!result) return jsonErr("支付记录不存在", 404);
    return jsonOk(result);
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : String(e), 400);
  }
}
