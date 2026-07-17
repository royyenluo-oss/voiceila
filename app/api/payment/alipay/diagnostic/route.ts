import { NextRequest } from "next/server";
import { isAdminPortalLoggedIn } from "@/lib/auth/admin-session";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getPool } from "@/lib/db/pool";
import { alipayConsoleHints, isAlipayPageActive, resolveAlipayConfig } from "@/lib/alipay/config";
import { alipayPagePay } from "@/lib/alipay/client";

/** 管理员/已登录商户可查看支付宝连通性（不返回密钥） */
export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  const admin = await isAdminPortalLoggedIn(req);
  if (!userId && !admin) return jsonErr("未登录", 401);

  const pool = getPool();
  const active = await isAlipayPageActive(pool);
  const config = await resolveAlipayConfig(pool);
  const hints = alipayConsoleHints();

  if (!config) {
    return jsonOk({
      active: false,
      message: "未配置 ALIPAY_APP_ID / ALIPAY_PRIVATE_KEY / ALIPAY_PUBLIC_KEY",
      hints,
    });
  }

  const dryRun = req.nextUrl.searchParams.get("test") === "1";
  let gatewayTest: { ok: boolean; message: string } | null = null;
  if (dryRun && admin) {
    try {
      const out = `VD${Date.now()}`.slice(0, 32);
      const html = alipayPagePay(config, {
        outTradeNo: out,
        totalAmountYuan: 0.01,
        subject: "Voiceila连通性测试",
      });
      gatewayTest = {
        ok: html.includes("<form") || html.includes("<FORM"),
        message: html.includes("form") ? "alipay.trade.page.pay 返回支付表单" : "响应异常，非支付表单",
      };
    } catch (e) {
      gatewayTest = { ok: false, message: e instanceof Error ? e.message : String(e) };
    }
  }

  return jsonOk({
    active,
    appId: config.appId,
    sandbox: config.sandbox,
    gatewayUrl: config.gatewayUrl,
    notifyUrl: config.notifyUrl,
    returnUrl: config.returnUrl,
    sellerId: config.sellerId || null,
    hasAesKey: Boolean(config.aesKey),
    hints,
    gatewayTest,
  });
}
