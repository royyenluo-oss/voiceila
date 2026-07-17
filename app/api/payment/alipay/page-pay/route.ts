import { NextRequest } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { executeAlipayPagePay } from "@/lib/alipay/page-pay-service";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: { storeId?: string; amountYuan?: number; description?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("Invalid JSON", 400);
  }

  const storeId = String(body.storeId ?? "").trim();
  const amountYuan = Number(body.amountYuan);
  if (!storeId) return jsonErr("缺少 storeId");
  if (!Number.isFinite(amountYuan) || amountYuan <= 0) return jsonErr("金额须大于 0");

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
    const result = await executeAlipayPagePay(pool, {
      storeId,
      amountYuan,
      description: String(body.description ?? `门店销售收款 ¥${amountYuan.toFixed(2)}`),
    });
    return jsonOk({
      paymentId: result.paymentId,
      outTradeNo: result.outTradeNo,
      payFormHtml: result.payFormHtml,
      amountYuan: result.amountYuan,
    });
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "创建支付宝支付失败", 400);
  }
}
