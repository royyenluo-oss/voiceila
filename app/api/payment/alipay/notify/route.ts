import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { parseNotifyBody, verifyAlipayNotify } from "@/lib/alipay/client";
import { resolveAlipayConfig } from "@/lib/alipay/config";
import { markAlipayNotifySuccess } from "@/lib/alipay/alipay-payment-shared";
import { activatePaidSubscription } from "@/lib/billing/subscription-service";

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const params = parseNotifyBody(raw);
  const config = await resolveAlipayConfig(getPool());
  if (!config) {
    return new NextResponse("fail", { status: 500 });
  }
  if (!verifyAlipayNotify(config, params)) {
    return new NextResponse("fail", { status: 400 });
  }

  const tradeStatus = params.trade_status ?? "";
  const outTradeNo = params.out_trade_no ?? "";
  const tradeNo = params.trade_no ?? "";

  if (outTradeNo && (tradeStatus === "TRADE_SUCCESS" || tradeStatus === "TRADE_FINISHED")) {
    if (outTradeNo.startsWith("SA")) {
      try {
        await activatePaidSubscription(getPool(), { outTradeNo, transactionId: tradeNo });
      } catch {
        return new NextResponse("fail", { status: 500 });
      }
    } else {
      await markAlipayNotifySuccess(getPool(), outTradeNo, tradeNo, tradeStatus, params);
    }
  }

  return new NextResponse("success");
}
