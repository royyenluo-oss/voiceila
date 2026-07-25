import type { Pool } from "pg";
import { resolveAlipayConfig } from "@/lib/alipay/config";
import { alipayTradeRefund, alipayWapPay } from "@/lib/alipay/client";
import { buildOutTradeNo } from "@/lib/wechat-pay/auth-code";
import {
  wechatJsapiPrepay,
  wechatNativePrepay,
  wechatQueryByOutTradeNo,
  wechatRefund,
} from "@/lib/wechat-pay/client";
import { resolvePlatformWechatRuntime } from "@/lib/wechat-pay/platform-runtime";
import { getWechatOpenidForUser } from "@/lib/auth/wechat-user";
import { calcProratedRefundFen } from "./plans";
import {
  activatePaidSubscription,
  createSubscriptionOrder,
  markOrderFailed,
} from "./subscription-service";
import type { BillingCycle, BillingPlanId } from "./plans";
import type { PayClientEnv } from "./pay-env";

function publicBase(): string {
  return (
    process.env.ALIPAY_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://www.zhihongxuan.com"
  ).replace(/\/$/, "");
}

export async function startSubscriptionCheckout(
  pool: Pool,
  input: {
    merchantId: string;
    ownerUserId: string;
    planId: BillingPlanId;
    cycle: BillingCycle;
    payChannel: "wechat" | "alipay";
    clientEnv: PayClientEnv;
    referredStaffId: string | null;
  }
) {
  if (
    (input.clientEnv === "miniprogram" || input.clientEnv === "wechat_browser") &&
    input.payChannel === "alipay"
  ) {
    throw new Error("微信内请使用微信支付");
  }

  if (input.payChannel === "wechat") {
    const preferMp = input.clientEnv === "miniprogram";
    const runtime = await resolvePlatformWechatRuntime(pool, { preferMiniProgramAppId: preferMp });
    if (!runtime) throw new Error("平台微信支付未配置完整，请在员工后台「支付配置」检查");

    const order = await createSubscriptionOrder(pool, input);
    const notifyUrl = runtime.notifyUrl || `${publicBase()}/api/payment/wechat/notify/platform`;

    try {
      if (preferMp) {
        const openid = await getWechatOpenidForUser(pool, input.ownerUserId);
        if (!openid) {
          await markOrderFailed(pool, order.id, "缺少微信 openid");
          throw new Error("请先用微信登录后再支付");
        }
        const prepay = await wechatJsapiPrepay({
          runtime,
          outTradeNo: order.out_trade_no,
          amountFen: order.amountFen,
          description: order.serviceLabel,
          openid,
          notifyUrl,
        });
        if (!prepay.ok) {
          await markOrderFailed(pool, order.id, prepay.errorMessage);
          throw new Error(prepay.errorMessage);
        }
        return {
          orderId: order.id,
          orderNo: order.order_no,
          outTradeNo: order.out_trade_no,
          amountFen: order.amountFen,
          payMode: "wechat_jsapi" as const,
          jsapiParams: prepay.payParams,
        };
      }

      const native = await wechatNativePrepay({
        runtime,
        outTradeNo: order.out_trade_no,
        amountFen: order.amountFen,
        description: order.serviceLabel,
        notifyUrl,
      });
      if (!native.ok) {
        await markOrderFailed(pool, order.id, native.errorMessage);
        throw new Error(native.errorMessage);
      }
      return {
        orderId: order.id,
        orderNo: order.order_no,
        outTradeNo: order.out_trade_no,
        amountFen: order.amountFen,
        payMode: "wechat_native" as const,
        codeUrl: native.codeUrl,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await markOrderFailed(pool, order.id, msg).catch(() => undefined);
      throw e;
    }
  }

  const config = await resolveAlipayConfig(pool);
  if (!config) throw new Error("平台支付宝未配置，请联系管理员");

  const order = await createSubscriptionOrder(pool, input);
  try {
    const returnUrl = `${publicBase()}/settings/billing?paid=1&orderNo=${encodeURIComponent(order.order_no)}`;
    const notifyUrl = config.notifyUrl || `${publicBase()}/api/payment/alipay/notify`;
    const payFormHtml = alipayWapPay(config, {
      outTradeNo: order.out_trade_no,
      totalAmountYuan: order.amountFen / 100,
      subject: order.serviceLabel,
      returnUrl,
      notifyUrl,
    });
    return {
      orderId: order.id,
      orderNo: order.order_no,
      outTradeNo: order.out_trade_no,
      amountFen: order.amountFen,
      payMode: "alipay_wap" as const,
      payFormHtml,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await markOrderFailed(pool, order.id, msg);
    throw e;
  }
}

export async function refundSubscriptionOrder(
  pool: Pool,
  input: {
    orderId: string;
    mode: "full" | "prorated";
    staffId: string | null;
  }
) {
  const r = await pool.query<{
    id: string;
    status: string;
    pay_channel: string | null;
    out_trade_no: string | null;
    transaction_id: string | null;
    amount_fen: number;
    refunded_fen: number;
    starts_at: Date | null;
    ends_at: Date | null;
    merchant_id: string;
  }>(`SELECT * FROM subscription_orders WHERE id = $1::uuid`, [input.orderId]);
  const order = r.rows[0];
  if (!order) throw new Error("订单不存在");
  if (order.status !== "paid" && order.status !== "partial_refunded") {
    throw new Error("仅支付成功的订单可退款");
  }
  if (!order.out_trade_no) throw new Error("缺少支付单号");

  const already = Number(order.refunded_fen) || 0;
  const remain = Math.max(0, order.amount_fen - already);
  if (remain <= 0) throw new Error("可退金额为 0");

  let amountFen = remain;
  if (input.mode === "prorated") {
    if (!order.starts_at || !order.ends_at) throw new Error("缺少生效时间，无法按使用期计算");
    amountFen = Math.min(
      remain,
      calcProratedRefundFen({
        amountFen: order.amount_fen,
        startsAtMs: new Date(order.starts_at).getTime(),
        endsAtMs: new Date(order.ends_at).getTime(),
        nowMs: Date.now(),
      })
    );
  }
  if (amountFen <= 0) throw new Error("按使用期计算后可退金额为 0");

  const outRefundNo = buildOutTradeNo("SR").slice(0, 32);
  const refundIns = await pool.query<{ id: string }>(
    `INSERT INTO subscription_refunds (
       order_id, mode, amount_fen, status, out_refund_no, created_by_staff_id
     ) VALUES ($1::uuid, $2, $3, 'pending', $4, $5::uuid)
     RETURNING id`,
    [order.id, input.mode, amountFen, outRefundNo, input.staffId]
  );

  try {
    let channelRefundId: string | null = null;

    if (order.pay_channel === "alipay") {
      const config = await resolveAlipayConfig(pool);
      if (!config) throw new Error("平台支付宝未配置");
      const result = await alipayTradeRefund(config, {
        outTradeNo: order.out_trade_no,
        refundAmountYuan: amountFen / 100,
        outRequestNo: outRefundNo,
        reason: input.mode === "full" ? "全额退款" : "按未使用时间退款",
      });
      channelRefundId = result.tradeNo;
    } else if (order.pay_channel === "wechat") {
      const runtime = await resolvePlatformWechatRuntime(pool);
      if (!runtime) throw new Error("平台微信支付未配置");
      const result = await wechatRefund({
        runtime,
        outTradeNo: order.out_trade_no,
        outRefundNo,
        refundFen: amountFen,
        totalFen: order.amount_fen,
        reason: input.mode === "full" ? "全额退款" : "按未使用时间退款",
      });
      if (!result.ok) throw new Error(result.errorMessage || "微信退款失败");
      channelRefundId = result.refundId ?? null;
    } else {
      throw new Error("未知付款方式，无法退款");
    }

    const newRefunded = already + amountFen;
    const newStatus = newRefunded >= order.amount_fen ? "refunded" : "partial_refunded";

    await pool.query(
      `UPDATE subscription_refunds SET status = 'success', channel_refund_id = $2 WHERE id = $1::uuid`,
      [refundIns.rows[0]!.id, channelRefundId]
    );
    await pool.query(
      `UPDATE subscription_orders SET
         status = $2, refunded_fen = $3, updated_at = now()
       WHERE id = $1::uuid`,
      [order.id, newStatus, newRefunded]
    );

    if (newStatus === "refunded") {
      await pool.query(
        `UPDATE merchant_subscriptions SET status = 'refunded', updated_at = now()
         WHERE source_order_id = $1::uuid AND status = 'active'`,
        [order.id]
      );
    }

    return { amountFen, status: newStatus, outRefundNo };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await pool.query(
      `UPDATE subscription_refunds SET status = 'failed', error_message = $2 WHERE id = $1::uuid`,
      [refundIns.rows[0]!.id, msg.slice(0, 500)]
    );
    throw e;
  }
}

export async function syncSubscriptionOrderByQuery(pool: Pool, orderNo: string) {
  const r = await pool.query<{
    id: string;
    out_trade_no: string;
    status: string;
    pay_channel: string | null;
  }>(`SELECT id, out_trade_no, status, pay_channel FROM subscription_orders WHERE order_no = $1`, [
    orderNo,
  ]);
  const order = r.rows[0];
  if (!order) throw new Error("订单不存在");
  if (order.status === "paid") return { status: "paid" as const };

  if (order.pay_channel === "wechat" && order.out_trade_no) {
    const runtime = await resolvePlatformWechatRuntime(pool);
    if (!runtime) return { status: order.status };
    const q = await wechatQueryByOutTradeNo({ runtime, outTradeNo: order.out_trade_no });
    if (q.ok || q.tradeState === "SUCCESS") {
      await activatePaidSubscription(pool, {
        orderId: order.id,
        transactionId: q.transactionId ?? null,
      });
      return { status: "paid" as const };
    }
    return { status: order.status };
  }

  const config = await resolveAlipayConfig(pool);
  if (!config || !order.out_trade_no) return { status: order.status };
  const { alipayTradeQuery } = await import("@/lib/alipay/client");
  const q = await alipayTradeQuery(config, order.out_trade_no);
  if (q.tradeStatus === "TRADE_SUCCESS" || q.tradeStatus === "TRADE_FINISHED") {
    await activatePaidSubscription(pool, {
      orderId: order.id,
      transactionId: q.tradeNo,
    });
    return { status: "paid" as const };
  }
  return { status: order.status };
}
