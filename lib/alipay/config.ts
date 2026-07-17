import type { Pool } from "pg";
import { getPlatformPaymentConfig } from "@/lib/platform-payment-config";
import type { AlipayConfig } from "./types";

const SANDBOX_GATEWAY = "https://openapi-sandbox.dl.alipaydev.com/gateway.do";
const PROD_GATEWAY = "https://openapi.alipay.com/gateway.do";

function publicBaseUrl(): string {
  return (
    process.env.ALIPAY_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://www.zhihongxuan.com"
  ).replace(/\/$/, "");
}

function readEnvAlipay(): Partial<AlipayConfig> {
  return {
    appId: process.env.ALIPAY_APP_ID?.trim() || "",
    privateKey: process.env.ALIPAY_PRIVATE_KEY?.trim() || "",
    alipayPublicKey: process.env.ALIPAY_PUBLIC_KEY?.trim() || "",
    aesKey: process.env.ALIPAY_AES_KEY?.trim() || "",
    sellerId: process.env.ALIPAY_SELLER_ID?.trim() || "",
    notifyUrl: process.env.ALIPAY_NOTIFY_URL?.trim() || "",
    returnUrl: process.env.ALIPAY_RETURN_URL?.trim() || "",
    sandbox: process.env.ALIPAY_SANDBOX === "1" || process.env.ALIPAY_SANDBOX === "true",
    gatewayUrl: process.env.ALIPAY_GATEWAY_URL?.trim() || "",
  };
}

export function isAlipayConfigComplete(c: Pick<AlipayConfig, "appId" | "privateKey" | "alipayPublicKey">): boolean {
  return Boolean(c.appId && c.privateKey && c.alipayPublicKey);
}

export async function resolveAlipayConfig(pool?: Pool): Promise<AlipayConfig | null> {
  const env = readEnvAlipay();
  let appId = env.appId ?? "";
  let privateKey = env.privateKey ?? "";
  let alipayPublicKey = env.alipayPublicKey ?? "";
  let enabled = Boolean(appId && privateKey && alipayPublicKey);

  if (pool && !enabled) {
    const platform = await getPlatformPaymentConfig(pool);
    if (platform.alipay_enabled) {
      appId = platform.alipay_app_id.trim();
      privateKey = platform.alipay_private_key.trim();
      alipayPublicKey = platform.alipay_public_key.trim();
      enabled = isAlipayConfigComplete({ appId, privateKey, alipayPublicKey });
    }
  }

  if (!enabled) return null;

  const sandbox = env.sandbox ?? false;
  const base = publicBaseUrl();
  return {
    appId,
    privateKey,
    alipayPublicKey,
    aesKey: env.aesKey ?? "",
    sellerId: env.sellerId ?? "",
    notifyUrl: env.notifyUrl || `${base}/api/payment/alipay/notify`,
    returnUrl: env.returnUrl || `${base}/payment/alipay/return`,
    sandbox,
    gatewayUrl: env.gatewayUrl || (sandbox ? SANDBOX_GATEWAY : PROD_GATEWAY),
  };
}

export async function isAlipayPageActive(pool?: Pool): Promise<boolean> {
  const cfg = await resolveAlipayConfig(pool);
  return cfg !== null;
}

/** 门店扫顾客支付宝付款码（当面付条码） */
export const isAlipayBarActive = isAlipayPageActive;

export function alipayConsoleHints(baseUrl = publicBaseUrl()): {
  gatewayUrl: string;
  sandboxGatewayUrl: string;
  notifyUrl: string;
  returnUrl: string;
} {
  return {
    gatewayUrl: PROD_GATEWAY,
    sandboxGatewayUrl: SANDBOX_GATEWAY,
    notifyUrl: `${baseUrl}/api/payment/alipay/notify`,
    returnUrl: `${baseUrl}/payment/alipay/return`,
  };
}
