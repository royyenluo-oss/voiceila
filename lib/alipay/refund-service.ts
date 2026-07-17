import type { PoolClient } from "pg";
import type { Pool } from "pg";
import { buildOutTradeNo } from "@/lib/wechat-pay/auth-code";
import { resolveAlipayConfig } from "./config";
import { alipayTradeRefund } from "./client";

export type AlipayRefundResult = {
  gatewayRefunded: boolean;
  alipayAmount: number;
  cashAmount: number;
  outRequestNo?: string;
  message?: string;
};

type OrigPayment = {
  id: string;
  out_trade_no: string;
  transaction_id: string | null;
  amount_fen: number;
};

export async function findAlipayPaymentForOrder(
  client: PoolClient,
  salesOrderId: string
): Promise<OrigPayment | null> {
  const r = await client.query<OrigPayment>(
    `SELECT id, out_trade_no, transaction_id, amount_fen
     FROM payment_transactions
     WHERE sales_order_id = $1::uuid AND channel IN ('alipay_bar', 'alipay_page') AND status = 'success'
     ORDER BY created_at DESC LIMIT 1`,
    [salesOrderId]
  );
  return r.rows[0] ?? null;
}

export async function sumRefundedAlipayForOrder(
  client: PoolClient,
  refOrderId: string
): Promise<number> {
  const r = await client.query<{ total: string }>(
    `SELECT COALESCE(SUM(paid_alipay), 0) AS total
     FROM sales_orders
     WHERE ref_order_id = $1::uuid AND order_kind = 'refund'`,
    [refOrderId]
  );
  return Number(r.rows[0]?.total ?? 0);
}

export async function executeAlipayRefundForSale(
  pool: Pool,
  params: {
    storeId: string;
    refOrderId: string;
    paidAlipayOnOrig: number;
    refundTotal: number;
    reason?: string;
  }
): Promise<AlipayRefundResult> {
  const client = await pool.connect();
  try {
    const payment = await findAlipayPaymentForOrder(client, params.refOrderId);
    if (!payment || params.paidAlipayOnOrig <= 0) {
      return {
        gatewayRefunded: false,
        alipayAmount: 0,
        cashAmount: params.refundTotal,
      };
    }

    const already = await sumRefundedAlipayForOrder(client, params.refOrderId);
    const alipayRemaining = Math.max(0, Math.round((params.paidAlipayOnOrig - already) * 100) / 100);
    const alipayAmount = Math.min(params.refundTotal, alipayRemaining);

    if (alipayAmount < 0.01) {
      return {
        gatewayRefunded: false,
        alipayAmount: 0,
        cashAmount: params.refundTotal,
      };
    }

    const config = await resolveAlipayConfig(pool);
    if (!config) {
      throw new Error("支付宝未配置，无法原路退款。请先在 .env.local 配置密钥，或改用手动退款记账。");
    }

    const outRequestNo = buildOutTradeNo("AR").slice(0, 64);
    const result = await alipayTradeRefund(config, {
      outTradeNo: payment.out_trade_no,
      refundAmountYuan: alipayAmount,
      outRequestNo,
      reason: params.reason ?? "门店退货退款",
    });

    await client.query(
      `INSERT INTO payment_transactions (
         store_id, channel, out_trade_no, transaction_id, amount_fen, status, trade_state,
         description, raw_last_response
       ) VALUES ($1::uuid, 'alipay_refund', $2, $3, $4, 'success', 'REFUND_SUCCESS', $5, $6::jsonb)`,
      [
        params.storeId,
        outRequestNo,
        result.tradeNo,
        -Math.round(alipayAmount * 100),
        `原单退款 ${payment.out_trade_no}`,
        JSON.stringify(result.raw),
      ]
    );

    return {
      gatewayRefunded: true,
      alipayAmount,
      cashAmount: Math.round((params.refundTotal - alipayAmount) * 100) / 100,
      outRequestNo,
      message: `支付宝已退 ¥${alipayAmount.toFixed(2)}`,
    };
  } finally {
    client.release();
  }
}
