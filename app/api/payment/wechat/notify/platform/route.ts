import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { decryptNotifyResource } from "@/lib/wechat-pay/sign";
import { getPlatformPaymentConfig } from "@/lib/platform-payment-config";
import { activatePaidSubscription } from "@/lib/billing/subscription-service";

type NotifyBody = {
  resource?: {
    ciphertext?: string;
    associated_data?: string;
    nonce?: string;
  };
};

/** 平台套餐微信支付回调 */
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

  const pool = getPool();
  const cfg = await getPlatformPaymentConfig(pool);
  if (!cfg.wechat_apiv3_key) {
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
      if (data.out_trade_no.startsWith("SW")) {
        await activatePaidSubscription(pool, {
          outTradeNo: data.out_trade_no,
          transactionId: data.transaction_id ?? null,
        });
      }
    }
  } catch {
    return NextResponse.json({ code: "FAIL", message: "decrypt failed" });
  }

  return NextResponse.json({ code: "SUCCESS", message: "成功" });
}
