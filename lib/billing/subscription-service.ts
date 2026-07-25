import type { Pool } from "pg";
import {
  cycleDurationMs,
  getPlan,
  periodYm,
  priceFenFor,
  type BillingCycle,
  type BillingPlanId,
  type UsageCounters,
  type UsageMetric,
  checkUsageQuota,
} from "./plans";
import { buildOutTradeNo } from "@/lib/wechat-pay/auth-code";

export type SubscriptionOrderStatus =
  | "draft"
  | "unpaid"
  | "failed"
  | "paid"
  | "refunded"
  | "partial_refunded";

export async function getActiveSubscription(pool: Pool, merchantId: string) {
  const r = await pool.query<{
    id: string;
    plan_id: string;
    billing_cycle: string;
    status: string;
    starts_at: Date;
    ends_at: Date;
  }>(
    `SELECT id, plan_id, billing_cycle, status, starts_at, ends_at
     FROM merchant_subscriptions
     WHERE merchant_id = $1::uuid AND status = 'active' AND ends_at > now()
     ORDER BY ends_at DESC
     LIMIT 1`,
    [merchantId]
  );
  return r.rows[0] ?? null;
}

export async function getOrCreateUsageCounters(pool: Pool, merchantId: string): Promise<UsageCounters> {
  const ym = periodYm();
  await pool.query(
    `INSERT INTO merchant_usage_counters (merchant_id, period_ym)
     VALUES ($1::uuid, $2)
     ON CONFLICT (merchant_id, period_ym) DO NOTHING`,
    [merchantId, ym]
  );
  const r = await pool.query<{ inbound_photo: number; sales_photo: number; ai_calls: number }>(
    `SELECT inbound_photo, sales_photo, ai_calls
     FROM merchant_usage_counters WHERE merchant_id = $1::uuid AND period_ym = $2`,
    [merchantId, ym]
  );
  const row = r.rows[0];
  return {
    inbound_photo: Number(row?.inbound_photo ?? 0),
    sales_photo: Number(row?.sales_photo ?? 0),
    ai_calls: Number(row?.ai_calls ?? 0),
  };
}

export async function incrementUsage(
  pool: Pool,
  merchantId: string,
  metric: Exclude<UsageMetric, "manual_sales">,
  by = 1
) {
  const ym = periodYm();
  const col =
    metric === "inbound_photo" ? "inbound_photo" : metric === "sales_photo" ? "sales_photo" : "ai_calls";
  await pool.query(
    `INSERT INTO merchant_usage_counters (merchant_id, period_ym, ${col})
     VALUES ($1::uuid, $2, $3)
     ON CONFLICT (merchant_id, period_ym) DO UPDATE SET
       ${col} = merchant_usage_counters.${col} + $3,
       updated_at = now()`,
    [merchantId, ym, by]
  );
}

export async function assertUsageAllowed(
  pool: Pool,
  merchantId: string,
  metric: UsageMetric
) {
  const sub = await getActiveSubscription(pool, merchantId);
  const plan = getPlan(sub?.plan_id ?? "free");
  const counters = await getOrCreateUsageCounters(pool, merchantId);
  return { plan, counters, check: checkUsageQuota(plan, counters, metric), subscription: sub };
}

export async function createSubscriptionOrder(
  pool: Pool,
  input: {
    merchantId: string;
    planId: BillingPlanId;
    cycle: BillingCycle;
    payChannel: "wechat" | "alipay";
    referredStaffId: string | null;
  }
) {
  if (input.planId === "free") throw new Error("免费版无需下单");
  const amountFen = priceFenFor(input.planId, input.cycle);
  if (amountFen <= 0) throw new Error("套餐金额无效");
  const plan = getPlan(input.planId);
  const orderNo = buildOutTradeNo("SO").slice(0, 28);
  const outTradeNo = buildOutTradeNo(input.payChannel === "alipay" ? "SA" : "SW").slice(0, 32);
  const serviceLabel = `${plan.name}（${input.cycle === "year" ? "年付" : "月付"}）`;

  const r = await pool.query<{ id: string; order_no: string; out_trade_no: string }>(
    `INSERT INTO subscription_orders (
       order_no, merchant_id, plan_id, billing_cycle, amount_fen, status, pay_channel,
       out_trade_no, service_label, referred_staff_id
     ) VALUES ($1, $2::uuid, $3, $4, $5, 'unpaid', $6, $7, $8, $9::uuid)
     RETURNING id, order_no, out_trade_no`,
    [
      orderNo,
      input.merchantId,
      input.planId,
      input.cycle,
      amountFen,
      input.payChannel,
      outTradeNo,
      serviceLabel,
      input.referredStaffId,
    ]
  );
  return { ...r.rows[0]!, amountFen, serviceLabel, plan };
}

export async function markOrderFailed(pool: Pool, orderId: string, message: string) {
  await pool.query(
    `UPDATE subscription_orders SET status = 'failed', error_message = $2, updated_at = now()
     WHERE id = $1::uuid AND status IN ('draft', 'unpaid', 'failed')`,
    [orderId, message.slice(0, 500)]
  );
}

/** 支付成功：写订单生效期 + 激活订阅 */
export async function activatePaidSubscription(
  pool: Pool,
  input: {
    orderId?: string;
    outTradeNo?: string;
    transactionId?: string | null;
  }
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const orderRes = await client.query<{
      id: string;
      merchant_id: string;
      plan_id: string;
      billing_cycle: string;
      amount_fen: number;
      status: string;
      service_label: string | null;
    }>(
      input.orderId
        ? `SELECT id, merchant_id, plan_id, billing_cycle, amount_fen, status, service_label
           FROM subscription_orders WHERE id = $1::uuid FOR UPDATE`
        : `SELECT id, merchant_id, plan_id, billing_cycle, amount_fen, status, service_label
           FROM subscription_orders WHERE out_trade_no = $1 FOR UPDATE`,
      [input.orderId ?? input.outTradeNo]
    );
    const order = orderRes.rows[0];
    if (!order) throw new Error("订阅订单不存在");
    if (order.status === "paid" || order.status === "refunded" || order.status === "partial_refunded") {
      await client.query("COMMIT");
      return { already: true as const, orderId: order.id };
    }

    const now = Date.now();
    const startsAt = new Date(now);
    const endsAt = new Date(now + cycleDurationMs(order.billing_cycle as BillingCycle));

    await client.query(
      `UPDATE subscription_orders SET
         status = 'paid',
         transaction_id = COALESCE($2, transaction_id),
         starts_at = $3,
         ends_at = $4,
         paid_at = now(),
         updated_at = now()
       WHERE id = $1::uuid`,
      [order.id, input.transactionId ?? null, startsAt.toISOString(), endsAt.toISOString()]
    );

    await client.query(
      `UPDATE merchant_subscriptions SET status = 'cancelled', updated_at = now()
       WHERE merchant_id = $1::uuid AND status = 'active'`,
      [order.merchant_id]
    );

    await client.query(
      `INSERT INTO merchant_subscriptions (
         merchant_id, plan_id, billing_cycle, status, starts_at, ends_at, source_order_id
       ) VALUES ($1::uuid, $2, $3, 'active', $4, $5, $6::uuid)`,
      [
        order.merchant_id,
        order.plan_id,
        order.billing_cycle,
        startsAt.toISOString(),
        endsAt.toISOString(),
        order.id,
      ]
    );

    await client.query("COMMIT");
    return { already: false as const, orderId: order.id, merchantId: order.merchant_id };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function listMerchantPaidOrders(pool: Pool, merchantId: string) {
  const r = await pool.query(
    `SELECT order_no, service_label, plan_id, billing_cycle, amount_fen,
            paid_at, starts_at, ends_at, status, pay_channel
     FROM subscription_orders
     WHERE merchant_id = $1::uuid AND status IN ('paid', 'refunded', 'partial_refunded')
     ORDER BY COALESCE(paid_at, created_at) DESC
     LIMIT 50`,
    [merchantId]
  );
  return r.rows;
}

export async function listAllSubscriptionOrders(
  pool: Pool,
  opts?: { status?: string; limit?: number; offset?: number }
) {
  const limit = Math.min(opts?.limit ?? 50, 200);
  const offset = opts?.offset ?? 0;
  const params: unknown[] = [];
  let where = "WHERE 1=1";
  if (opts?.status) {
    params.push(opts.status);
    where += ` AND o.status = $${params.length}`;
  }
  params.push(limit, offset);
  const r = await pool.query(
    `SELECT o.*,
            m.shop_name,
            m.contact_phone,
            s.display_name AS referrer_name,
            s.phone AS referrer_phone
     FROM subscription_orders o
     JOIN merchants m ON m.id = o.merchant_id
     LEFT JOIN platform_admins s ON s.id = o.referred_staff_id
     ${where}
     ORDER BY o.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return r.rows;
}
