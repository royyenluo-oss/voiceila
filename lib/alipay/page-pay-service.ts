import type { Pool } from "pg";
import { buildOutTradeNo, yuanToFen } from "@/lib/wechat-pay/auth-code";
import { resolveAlipayConfig } from "./config";
import { alipayPagePay } from "./client";

export type PagePayOutput = {
  paymentId: string;
  outTradeNo: string;
  payFormHtml: string;
  amountYuan: number;
  amountFen: number;
};

/** 电脑网站支付：用于平台套餐等「顾客扫商户码」场景（非门店扫顾客码） */
export async function executeAlipayPagePay(
  pool: Pool,
  input: { storeId: string; amountYuan: number; description: string; outTradeNo?: string }
): Promise<PagePayOutput> {
  const config = await resolveAlipayConfig(pool);
  if (!config) throw new Error("支付宝未配置，请在 .env.local 填写 ALIPAY_APP_ID / 私钥 / 支付宝公钥");

  const amountFen = yuanToFen(input.amountYuan);
  if (amountFen <= 0) throw new Error("收款金额须大于 0");

  const outTradeNo = (input.outTradeNo ?? buildOutTradeNo("AP")).slice(0, 32);
  const ins = await pool.query<{ id: string }>(
    `INSERT INTO payment_transactions (
       store_id, channel, out_trade_no, amount_fen, status, description
     ) VALUES ($1::uuid, 'alipay_page', $2, $3, 'pending', $4)
     RETURNING id`,
    [input.storeId, outTradeNo, amountFen, input.description.slice(0, 127)]
  );
  const paymentId = ins.rows[0].id;

  try {
    const payFormHtml = alipayPagePay(config, {
      outTradeNo,
      totalAmountYuan: input.amountYuan,
      subject: input.description,
    });
    await pool.query(
      `UPDATE payment_transactions SET status = 'paying', updated_at = now() WHERE id = $1::uuid`,
      [paymentId]
    );
    return { paymentId, outTradeNo, payFormHtml, amountYuan: input.amountYuan, amountFen };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await pool.query(
      `UPDATE payment_transactions SET status = 'failed', error_message = $2, updated_at = now() WHERE id = $1::uuid`,
      [paymentId, msg.slice(0, 500)]
    );
    throw e;
  }
}
