import type { Pool } from "pg";
import {
  getPlatformPaymentConfig,
  isWechatPlatformActive,
} from "@/lib/platform-payment-config";
import type { WechatPayRuntime } from "@/lib/wechat-pay/types";

function publicBase(): string {
  return (
    process.env.ALIPAY_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://www.zhihongxuan.com"
  ).replace(/\/$/, "");
}

/** 平台收套餐费：小程序 JSAPI 优先用小程序 AppID */
export async function resolvePlatformWechatRuntime(
  pool: Pool,
  opts?: { preferMiniProgramAppId?: boolean }
): Promise<WechatPayRuntime | null> {
  const c = await getPlatformPaymentConfig(pool);
  if (!isWechatPlatformActive(c)) return null;

  const mpAppId = process.env.WECHAT_MP_APP_ID?.trim() || "";
  const appId =
    opts?.preferMiniProgramAppId && mpAppId ? mpAppId : c.wechat_app_id.trim() || mpAppId;

  return {
    mchId: c.wechat_mch_id.trim(),
    appId,
    apiV3Key: c.wechat_apiv3_key.trim(),
    certSerialNo: c.wechat_cert_serial_no.trim(),
    keyPath: c.wechat_key_path.trim(),
    certPath: c.wechat_cert_path.trim(),
    notifyUrl:
      c.wechat_notify_url.trim() || `${publicBase()}/api/payment/wechat/notify/platform`,
  };
}
