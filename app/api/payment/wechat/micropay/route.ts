import { NextRequest } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { logMerchantOperationFailureSafe } from "@/lib/platform/merchant-audit";
import { executeWechatMicropay } from "@/lib/wechat-pay/micropay-service";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const storeId = String(body.storeId ?? "").trim();
  const authCode = String(body.authCode ?? "").trim();
  const amountYuan = Number(body.amountYuan);
  const description = String(body.description ?? "门店收款").trim() || "门店收款";

  if (!storeId || !authCode) return jsonErr("缺少 storeId 或 authCode");
  if (!Number.isFinite(amountYuan) || amountYuan <= 0) return jsonErr("收款金额无效");

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
    const result = await executeWechatMicropay(pool, { storeId, authCode, amountYuan, description });
    return jsonOk({
      paymentId: result.paymentId,
      outTradeNo: result.outTradeNo,
      transactionId: result.transactionId,
      amountYuan: result.amountYuan,
      status: result.status,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logMerchantOperationFailureSafe(pool, {
      action: "wechat_micropay_fail",
      userId,
      storeId,
      message: msg,
      httpStatus: 400,
    });
    return jsonErr(msg, 400);
  }
}
