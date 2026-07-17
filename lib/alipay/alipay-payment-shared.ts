import type { Pool } from "pg";
import { yuanToFen } from "@/lib/wechat-pay/auth-code";
import { resolveAlipayConfig } from "./config";
import { alipayTradeQuery } from "./client";

const ALIPAY_CHANNELS = ["alipay_bar", "alipay_page"] as const;
const SUCCESS_STATUSES = new Set(["TRADE_SUCCESS", "TRADE_FINISHED"]);

export type AlipayPaymentStatus = {
  paymentId: string;
  outTradeNo: string;
  transactionId: string | null;
  amountYuan: number;
  amountFen: number;
  status: "pending" | "paying" | "success" | "failed";
  message?: string;
};

async function syncFromGateway(
  pool: Pool,
  paymentId: string,
  outTradeNo: string
): Promise<AlipayPaymentStatus | null> {
  const config = await resolveAlipayConfig(pool);
  if (!config) return null;

  const r = await pool.query<{
    id: string;
    amount_fen: number;
    status: string;
    transaction_id: string | null;
    error_message: string | null;
  }>(`SELECT id, amount_fen, status, transaction_id, error_message FROM payment_transactions WHERE id = $1::uuid`, [
    paymentId,
  ]);
  const row = r.rows[0];
  if (!row) return null;

  if (row.status === "success") {
    return {
      paymentId: row.id,
      outTradeNo,
      transactionId: row.transaction_id,
      amountYuan: row.amount_fen / 100,
      amountFen: row.amount_fen,
      status: "success",
    };
  }

  try {
    const q = await alipayTradeQuery(config, outTradeNo);
    if (SUCCESS_STATUSES.has(q.tradeStatus)) {
      await pool.query(
        `UPDATE payment_transactions SET
           status = 'success', trade_state = $2, transaction_id = $3,
           raw_last_response = $4::jsonb, updated_at = now()
         WHERE id = $1::uuid`,
        [paymentId, q.tradeStatus, q.tradeNo, JSON.stringify(q.raw)]
      );
      return {
        paymentId: row.id,
        outTradeNo,
        transactionId: q.tradeNo,
        amountYuan: row.amount_fen / 100,
        amountFen: row.amount_fen,
        status: "success",
      };
    }
    if (q.tradeStatus === "TRADE_CLOSED") {
      await pool.query(
        `UPDATE payment_transactions SET status = 'failed', trade_state = $2, error_message = $3, updated_at = now()
         WHERE id = $1::uuid`,
        [paymentId, q.tradeStatus, "交易已关闭"]
      );
      return {
        paymentId: row.id,
        outTradeNo,
        transactionId: q.tradeNo,
        amountYuan: row.amount_fen / 100,
        amountFen: row.amount_fen,
        status: "failed",
        message: "交易已关闭",
      };
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return {
      paymentId: row.id,
      outTradeNo,
      transactionId: row.transaction_id,
      amountYuan: row.amount_fen / 100,
      amountFen: row.amount_fen,
      status: row.status === "failed" ? "failed" : "paying",
      message: msg,
    };
  }

  return {
    paymentId: row.id,
    outTradeNo,
    transactionId: row.transaction_id,
    amountYuan: row.amount_fen / 100,
    amountFen: row.amount_fen,
    status: row.status === "failed" ? "failed" : "paying",
    message: row.error_message ?? undefined,
  };
}

export async function queryAlipayPaymentById(
  pool: Pool,
  params: { paymentId: string; storeId: string }
): Promise<AlipayPaymentStatus | null> {
  const r = await pool.query<{ id: string; out_trade_no: string; store_id: string; channel: string }>(
    `SELECT id, out_trade_no, store_id, channel FROM payment_transactions
     WHERE id = $1::uuid AND channel = ANY($2::text[])`,
    [params.paymentId, ALIPAY_CHANNELS]
  );
  const row = r.rows[0];
  if (!row || row.store_id !== params.storeId) return null;
  return syncFromGateway(pool, row.id, row.out_trade_no);
}

export async function assertAlipayPaymentForCheckout(
  pool: Pool,
  params: { paymentId: string; storeId: string; expectedAmountYuan: number }
): Promise<void> {
  const synced = await queryAlipayPaymentById(pool, params);
  if (!synced) throw new Error("支付宝收款记录不存在");
  if (synced.status !== "success") throw new Error("支付宝收款尚未成功，请重新扫码收款");

  const r = await pool.query<{ sales_order_id: string | null; amount_fen: number }>(
    `SELECT sales_order_id, amount_fen FROM payment_transactions WHERE id = $1::uuid`,
    [params.paymentId]
  );
  const row = r.rows[0];
  if (!row) throw new Error("支付宝收款记录不存在");
  if (row.sales_order_id) throw new Error("该支付宝收款已用于其他订单");

  const expectedFen = yuanToFen(params.expectedAmountYuan);
  if (row.amount_fen !== expectedFen) {
    throw new Error(
      `支付宝收款金额不匹配（已收 ¥${(row.amount_fen / 100).toFixed(2)}，提交 ¥${params.expectedAmountYuan.toFixed(2)}）`
    );
  }
}

export async function markAlipayNotifySuccess(
  pool: Pool,
  outTradeNo: string,
  tradeNo: string,
  tradeStatus: string,
  raw: Record<string, unknown>
): Promise<void> {
  await pool.query(
    `UPDATE payment_transactions SET
       status = 'success', trade_state = $2, transaction_id = $3,
       raw_last_response = $4::jsonb, updated_at = now()
     WHERE out_trade_no = $1 AND channel = ANY($5::text[]) AND status IN ('pending', 'paying')`,
    [outTradeNo, tradeStatus, tradeNo, JSON.stringify(raw), ALIPAY_CHANNELS]
  );
}
