import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { decryptNotifyResource } from "@/lib/wechat-pay/sign";
import { getStorePaymentConfig } from "@/lib/store-payment-config";

type NotifyBody = {
  id?: string;
  create_time?: string;
  resource_type?: string;
  event_type?: string;
  summary?: string;
  resource?: {
    algorithm?: string;
    ciphertext?: string;
    associated_data?: string;
    nonce?: string;
    original_type?: string;
  };
};

export async function POST(req: Request) {
  let body: NotifyBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ code: "FAIL", message: "invalid json" });
  }

  const resource = body.resource;
  if (!resource?.ciphertext || !resource.nonce) {
    return NextResponse.json({ code: "FAIL", message: "missing resource" });
  }

  const url = new URL(req.url);
  const outTradeNo = url.searchParams.get("out_trade_no")?.trim();
  const pool = getPool();

  let storeId = url.searchParams.get("store_id")?.trim();
  if (!storeId && outTradeNo) {
    const tr = await pool.query<{ store_id: string }>(
      `SELECT store_id FROM payment_transactions WHERE out_trade_no = $1 LIMIT 1`,
      [outTradeNo]
    );
    storeId = tr.rows[0]?.store_id;
  }

  if (!storeId) {
    return NextResponse.json({ code: "SUCCESS", message: "成功" });
  }

  const cfg = await getStorePaymentConfig(pool, storeId);
  if (!cfg?.wechat_apiv3_key) {
    return NextResponse.json({ code: "FAIL", message: "config missing" });
  }

  try {
    const plain = decryptNotifyResource({
      apiV3Key: cfg.wechat_apiv3_key,
      nonce: resource.nonce,
      associatedData: resource.associated_data ?? "",
      ciphertext: resource.ciphertext,
    });
    const data = JSON.parse(plain) as {
      out_trade_no?: string;
      transaction_id?: string;
      trade_state?: string;
    };

    if (data.out_trade_no && data.trade_state === "SUCCESS") {
      await pool.query(
        `UPDATE payment_transactions SET
           status = 'success', trade_state = $2, transaction_id = $3,
           raw_last_response = $4::jsonb, updated_at = now()
         WHERE out_trade_no = $1 AND status <> 'success'`,
        [data.out_trade_no, data.trade_state, data.transaction_id ?? null, plain]
      );
    }
  } catch {
    return NextResponse.json({ code: "FAIL", message: "decrypt failed" });
  }

  return NextResponse.json({ code: "SUCCESS", message: "成功" });
}
