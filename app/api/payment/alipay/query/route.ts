import { NextRequest } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { queryAlipayPaymentById } from "@/lib/alipay/alipay-payment-shared";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const storeId = req.nextUrl.searchParams.get("storeId")?.trim() ?? "";
  const paymentId = req.nextUrl.searchParams.get("paymentId")?.trim() ?? "";
  if (!storeId || !paymentId) return jsonErr("缺少 storeId 或 paymentId");

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
    const status = await queryAlipayPaymentById(pool, { paymentId, storeId });
    if (!status) return jsonErr("支付记录不存在", 404);
    return jsonOk(status);
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "查询失败", 400);
  }
}
