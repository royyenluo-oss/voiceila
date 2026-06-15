import type { Pool } from "pg";
import {
  buildOutTradeNo,
  isWechatAuthCode,
  yuanToFen,
} from "@/lib/wechat-pay/auth-code";
import {
  pollWechatMicropay,
  wechatMicropay,
} from "@/lib/wechat-pay/client";
import type { WechatPayRuntime } from "@/lib/wechat-pay/types";
import { resolveStoreWechatRuntime } from "@/lib/store-payment-config";

/** 付款码支付时解析 AppID：门店配置优先，其次环境变量（不阻断保存配置） */
export function resolveMicropayAppId(storeAppId: string): string {
  const fromStore = storeAppId.trim();
  if (fromStore) return fromStore;
  return (
    process.env.WECHAT_MP_APP_ID?.trim() ||
    process.env.WECHAT_OPEN_APP_ID?.trim() ||
    ""
  );
}

export type MicropayInput = {
  storeId: string;
  authCode: string;
  amountYuan: number;
  description: string;
  outTradeNo?: string;
};

export type MicropayOutput = {
  paymentId: string;
  outTradeNo: string;
  transactionId: string | null;
  amountYuan: number;
  amountFen: number;
  status: "success" | "failed" | "paying";
  message?: string;
};

function prepareRuntime(runtime: WechatPayRuntime, storeAppId: string): WechatPayRuntime {
  return { ...runtime, appId: resolveMicropayAppId(storeAppId) };
}

async function markPaymentFailed(
  pool: Pool,
  paymentId: string,
  message: string,
  tradeState = "PAYERROR"
): Promise<void> {
  await pool.query(
    `UPDATE payment_transactions SET
       status = 'failed', trade_state = $2, error_message = $3, updated_at = now()
     WHERE id = $1::uuid`,
    [paymentId, tradeState, message.slice(0, 500)]
  );
}

export async function executeWechatMicropay(pool: Pool, input: MicropayInput): Promise<MicropayOutput> {
  const baseRuntime = await resolveStoreWechatRuntime(pool, input.storeId);
  if (!baseRuntime) {
    throw new Error("门店未启用或未完整配置微信付款码收款");
  }
  const runtime = prepareRuntime(baseRuntime, baseRuntime.appId);

  const authCode = input.authCode.trim();
  if (!isWechatAuthCode(authCode)) {
    throw new Error("付款码格式无效，请扫描顾客微信/支付宝付款码（18位数字）");
  }

  const amountFen = yuanToFen(input.amountYuan);
  if (amountFen <= 0) {
    throw new Error("收款金额须大于 0");
  }

  const outTradeNo = (input.outTradeNo ?? buildOutTradeNo()).slice(0, 32);
  const authTail = authCode.slice(-4);

  const ins = await pool.query<{ id: string }>(
    `INSERT INTO payment_transactions (
       store_id, channel, out_trade_no, amount_fen, status, auth_code_tail, description
     ) VALUES ($1::uuid, 'wechat_micropay', $2, $3, 'pending', $4, $5)
     RETURNING id`,
    [input.storeId, outTradeNo, amountFen, authTail, input.description.slice(0, 127)]
  );
  const paymentId = ins.rows[0].id;

  try {
    const first = await wechatMicropay({
      runtime,
      authCode,
      outTradeNo,
      amountFen,
      description: input.description,
      storeId: input.storeId,
    });

    if (first.ok && first.transactionId) {
      await pool.query(
        `UPDATE payment_transactions SET
           status = 'success', trade_state = $2, transaction_id = $3,
           raw_last_response = $4::jsonb, updated_at = now()
         WHERE id = $1::uuid`,
        [paymentId, first.tradeState, first.transactionId, JSON.stringify(first.raw)]
      );
      return {
        paymentId,
        outTradeNo,
        transactionId: first.transactionId,
        amountYuan: input.amountYuan,
        amountFen,
        status: "success",
      };
    }

    if (first.needQuery) {
      await pool.query(
        `UPDATE payment_transactions SET status = 'paying', trade_state = $2, raw_last_response = $3::jsonb, updated_at = now()
         WHERE id = $1::uuid`,
        [paymentId, first.tradeState, JSON.stringify(first.raw)]
      );
      const polled = await pollWechatMicropay({ runtime, outTradeNo });
      if (polled.ok && polled.transactionId) {
        await pool.query(
          `UPDATE payment_transactions SET
             status = 'success', trade_state = $2, transaction_id = $3,
             raw_last_response = $4::jsonb, updated_at = now()
           WHERE id = $1::uuid`,
          [paymentId, polled.tradeState, polled.transactionId, JSON.stringify(polled.raw)]
        );
        return {
          paymentId,
          outTradeNo,
          transactionId: polled.transactionId,
          amountYuan: input.amountYuan,
          amountFen,
          status: "success",
        };
      }
      const errMsg = polled.errorMessage ?? polled.tradeStateDesc ?? "支付未完成";
      await markPaymentFailed(pool, paymentId, errMsg, polled.tradeState);
      throw new Error(errMsg);
    }

    const errMsg = first.errorMessage ?? first.tradeStateDesc ?? "微信支付失败";
    await markPaymentFailed(pool, paymentId, errMsg, first.tradeState || "PAYERROR");
    throw new Error(errMsg);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await pool.query(
      `UPDATE payment_transactions SET status = 'failed', error_message = $2, updated_at = now()
       WHERE id = $1::uuid AND status IN ('pending', 'paying')`,
      [paymentId, msg.slice(0, 500)]
    );
    throw e;
  }
}

export async function assertWechatPaymentForCheckout(
  pool: Pool,
  params: {
    paymentId: string;
    storeId: string;
    expectedAmountYuan: number;
  }
): Promise<void> {
  const r = await pool.query<{
    store_id: string;
    amount_fen: number;
    status: string;
    sales_order_id: string | null;
  }>(
    `SELECT store_id, amount_fen, status, sales_order_id FROM payment_transactions WHERE id = $1::uuid`,
    [params.paymentId]
  );
  const row = r.rows[0];
  if (!row) throw new Error("微信收款记录不存在");
  if (row.store_id !== params.storeId) throw new Error("微信收款记录与门店不匹配");
  if (row.status !== "success") throw new Error("微信收款尚未成功，请重新扫码");
  if (row.sales_order_id) throw new Error("该微信收款已用于其他订单");
  const expectedFen = yuanToFen(params.expectedAmountYuan);
  if (row.amount_fen !== expectedFen) {
    throw new Error(`微信收款金额不匹配（已收 ¥${(row.amount_fen / 100).toFixed(2)}，提交 ¥${params.expectedAmountYuan.toFixed(2)}）`);
  }
}

export async function bindPaymentToOrder(
  pool: Pool,
  paymentId: string,
  orderId: string,
  orderNo: string
): Promise<void> {
  await pool.query(
    `UPDATE payment_transactions SET sales_order_id = $2::uuid, sales_order_no = $3, updated_at = now()
     WHERE id = $1::uuid AND sales_order_id IS NULL`,
    [paymentId, orderId, orderNo]
  );
}

export async function queryWechatPaymentStatus(
  pool: Pool,
  params: { paymentId: string; storeId: string }
): Promise<MicropayOutput | null> {
  const r = await pool.query<{
    id: string;
    out_trade_no: string;
    transaction_id: string | null;
    amount_fen: number;
    status: string;
    error_message: string | null;
  }>(
    `SELECT id, out_trade_no, transaction_id, amount_fen, status, error_message
     FROM payment_transactions
     WHERE id = $1::uuid AND store_id = $2::uuid`,
    [params.paymentId, params.storeId]
  );
  const row = r.rows[0];
  if (!row) return null;

  if (row.status === "paying") {
    const baseRuntime = await resolveStoreWechatRuntime(pool, params.storeId);
    if (baseRuntime) {
      const runtime = prepareRuntime(baseRuntime, baseRuntime.appId);
      const polled = await pollWechatMicropay({ runtime, outTradeNo: row.out_trade_no, maxAttempts: 1 });
      if (polled.ok && polled.transactionId) {
        await pool.query(
          `UPDATE payment_transactions SET status = 'success', trade_state = $2, transaction_id = $3,
             raw_last_response = $4::jsonb, updated_at = now() WHERE id = $1::uuid`,
          [row.id, polled.tradeState, polled.transactionId, JSON.stringify(polled.raw)]
        );
        row.status = "success";
        row.transaction_id = polled.transactionId;
      }
    }
  }

  return {
    paymentId: row.id,
    outTradeNo: row.out_trade_no,
    transactionId: row.transaction_id,
    amountYuan: row.amount_fen / 100,
    amountFen: row.amount_fen,
    status: row.status === "success" ? "success" : row.status === "paying" ? "paying" : "failed",
    message: row.error_message ?? undefined,
  };
}
