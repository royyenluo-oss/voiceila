import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { getMerchantForUser } from "@/lib/merchant/ensure";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { BILLING_PLANS, formatFenYuan, getPlan } from "@/lib/billing/plans";
import {
  getActiveSubscription,
  getOrCreateUsageCounters,
  listMerchantPaidOrders,
} from "@/lib/billing/subscription-service";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantForUser(pool, userId);
  if (!merchant) return jsonErr("商户不存在", 404);

  const sub = await getActiveSubscription(pool, merchant.id);
  const plan = getPlan(sub?.plan_id ?? "free");
  const counters = await getOrCreateUsageCounters(pool, merchant.id);
  const history = await listMerchantPaidOrders(pool, merchant.id);

  return jsonOk({
    plan: {
      id: plan.id,
      name: plan.name,
      tagline: plan.tagline,
    },
    subscription: sub
      ? {
          startsAt: sub.starts_at,
          endsAt: sub.ends_at,
          cycle: sub.billing_cycle,
        }
      : null,
    usage: {
      periodYm: counters,
      inboundPhoto: { used: counters.inbound_photo, limit: plan.softCapPhoto ?? plan.quotaInboundPhoto },
      salesPhoto: { used: counters.sales_photo, limit: plan.softCapPhoto ?? plan.quotaSalesPhoto },
      aiCalls: { used: counters.ai_calls, limit: plan.quotaAi },
    },
    catalog: BILLING_PLANS.map((p) => ({
      id: p.id,
      name: p.name,
      tagline: p.tagline,
      priceMonth: formatFenYuan(p.priceMonthFen),
      priceYear: formatFenYuan(p.priceYearFen),
      priceMonthFen: p.priceMonthFen,
      priceYearFen: p.priceYearFen,
      benefits: p.benefits,
      limitedNotes: p.limitedNotes,
      quotas: {
        inboundPhoto: p.softCapPhoto ?? p.quotaInboundPhoto,
        salesPhoto: p.softCapPhoto ?? p.quotaSalesPhoto,
        aiCalls: p.quotaAi,
      },
    })),
    history: history.map((h) => ({
      orderNo: h.order_no,
      serviceLabel: h.service_label,
      amountFen: h.amount_fen,
      amountYuan: formatFenYuan(Number(h.amount_fen)),
      paidAt: h.paid_at,
      startsAt: h.starts_at,
      endsAt: h.ends_at,
      status: h.status,
      payChannel: h.pay_channel,
    })),
  });
}
