import type { Pool } from "pg";
import { buildOutTradeNo, isAlipayAuthCode, yuanToFen } from "@/lib/wechat-pay/auth-code";
import { resolveAlipayConfig } from "./config";
import { alipayTradeBarPay, pollAlipayBarPay } from "./client";
import {
  assertAlipayPaymentForCheckout,
  queryAlipayPaymentById,
} from "./alipay-payment-shared";

export type BarPayOutput = {
  paymentId: string;
  outTradeNo: string;
  transactionId: string | null;
  amountYuan: number;
  amountFen: number;
  status: "success" | "failed" | "paying";
  message?: string;
};

export { assertAlipayPaymentForCheckout, queryAlipayPaymentById };

export async function executeAlipayBarPay(
  pool: Pool,
  input: { storeId: string; authCode: string; amountYuan: number; description: string; outTradeNo?: string }
): Promise<BarPayOutput> {
  const config = await resolveAlipayConfig(pool);
  if (!config) throw new Error("支付宝未配置，请在 .env.local 填写 ALIPAY_APP_ID / 私钥 / 支付宝公钥");

  const authCode = input.authCode.trim();
  if (!isAlipayAuthCode(authCode)) {
    throw new Error("付款码格式无效，请扫描顾客支付宝付款码（16–24 位数字，25–30 开头）");
  }

  const amountFen = yuanToFen(input.amountYuan);
  if (amountFen <= 0) throw new Error("收款金额须大于 0");

  const outTradeNo = (input.outTradeNo ?? buildOutTradeNo("AB")).slice(0, 32);
  const authTail = authCode.slice(-4);

  const ins = await pool.query<{ id: string }>(
    `INSERT INTO payment_transactions (
       store_id, channel, out_trade_no, amount_fen, status, auth_code_tail, description
     ) VALUES ($1::uuid, 'alipay_bar', $2, $3, 'pending', $4, $5)
     RETURNING id`,
    [input.storeId, outTradeNo, amountFen, authTail, input.description.slice(0, 127)]
  );
  const paymentId = ins.rows[0].id;

  try {
    const first = await alipayTradeBarPay(config, {
      outTradeNo,
      authCode,
      totalAmountYuan: input.amountYuan,
      subject: input.description,
    });

    if (first.ok && first.tradeNo) {
      await pool.query(
        `UPDATE payment_transactions SET
           status = 'success', trade_state = 'TRADE_SUCCESS', transaction_id = $2,
           raw_last_response = $3::jsonb, updated_at = now()
         WHERE id = $1::uuid`,
        [paymentId, first.tradeNo, JSON.stringify(first.raw)]
      );
      return {
        paymentId,
        outTradeNo,
        transactionId: first.tradeNo,
        amountYuan: input.amountYuan,
        amountFen,
        status: "success",
      };
    }

    if (first.needQuery) {
      await pool.query(
        `UPDATE payment_transactions SET status = 'paying', trade_state = 'WAIT_BUYER_PAY',
           raw_last_response = $2::jsonb, updated_at = now()
         WHERE id = $1::uuid`,
        [paymentId, JSON.stringify(first.raw)]
      );
      const polled = await pollAlipayBarPay(config, outTradeNo);
      if (polled.ok && polled.tradeNo) {
        await pool.query(
          `UPDATE payment_transactions SET
             status = 'success', trade_state = $2, transaction_id = $3,
             raw_last_response = $4::jsonb, updated_at = now()
           WHERE id = $1::uuid`,
          [paymentId, polled.tradeStatus, polled.tradeNo, JSON.stringify(polled.raw)]
        );
        return {
          paymentId,
          outTradeNo,
          transactionId: polled.tradeNo,
          amountYuan: input.amountYuan,
          amountFen,
          status: "success",
        };
      }
      const errMsg = polled.errorMessage ?? "支付未完成";
      await markFailed(pool, paymentId, errMsg, polled.tradeStatus);
      throw new Error(errMsg);
    }

    const errMsg = first.errorMessage ?? "支付宝收款失败";
    await markFailed(pool, paymentId, errMsg);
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

async function markFailed(
  pool: Pool,
  paymentId: string,
  message: string,
  tradeState = "PAYERROR"
): Promise<void> {
  await pool.query(
    `UPDATE payment_transactions SET status = 'failed', trade_state = $2, error_message = $3, updated_at = now()
     WHERE id = $1::uuid`,
    [paymentId, tradeState, message.slice(0, 500)]
  );
}
