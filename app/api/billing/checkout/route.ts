import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { getMerchantForUser } from "@/lib/merchant/ensure";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { startSubscriptionCheckout, syncSubscriptionOrderByQuery } from "@/lib/billing/checkout";
import type { BillingCycle, BillingPlanId } from "@/lib/billing/plans";
import type { PayClientEnv } from "@/lib/billing/pay-env";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantForUser(pool, userId);
  if (!merchant) return jsonErr("商户不存在", 404);

  let body: {
    planId?: string;
    cycle?: string;
    payChannel?: string;
    clientEnv?: string;
    action?: string;
    orderNo?: string;
  };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  if (body.action === "sync" && body.orderNo) {
    try {
      const r = await syncSubscriptionOrderByQuery(pool, body.orderNo);
      return jsonOk(r);
    } catch (e) {
      return jsonErr(e instanceof Error ? e.message : "同步失败", 400);
    }
  }

  const planId = body.planId as BillingPlanId;
  const cycle = (body.cycle === "year" ? "year" : "month") as BillingCycle;
  const payChannel = body.payChannel === "wechat" ? "wechat" : "alipay";
  const clientEnv = (
    body.clientEnv === "miniprogram" || body.clientEnv === "wechat_browser"
      ? body.clientEnv
      : "other"
  ) as PayClientEnv;

  if (planId !== "wealth" && planId !== "ai_pro") {
    return jsonErr("请选择财富版或 AI 智盈版");
  }

  const referred = await pool.query<{ referred_staff_id: string | null }>(
    `SELECT referred_staff_id FROM merchants WHERE id = $1::uuid`,
    [merchant.id]
  );

  try {
    const out = await startSubscriptionCheckout(pool, {
      merchantId: merchant.id,
      ownerUserId: userId,
      planId,
      cycle,
      payChannel,
      clientEnv,
      referredStaffId: referred.rows[0]?.referred_staff_id ?? null,
    });
    return jsonOk(out);
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "下单失败", 400);
  }
}
