import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import {
  getPlatformPaymentConfig,
  isWechatPlatformConfigComplete,
  toPublicPlatformPaymentConfig,
  upsertPlatformPaymentConfig,
} from "@/lib/platform-payment-config";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;
  const pool = getPool();
  const cfg = await getPlatformPaymentConfig(pool);
  return withAdminActivity(jsonOk({ config: toPublicPlatformPaymentConfig(cfg) }));
}

export async function PUT(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const pool = getPool();
  const cur = await getPlatformPaymentConfig(pool);

  if (body.wechat_enabled === true) {
    const merged = {
      wechat_mch_id: String(body.wechat_mch_id ?? cur.wechat_mch_id).trim(),
      wechat_app_id: String(body.wechat_app_id ?? cur.wechat_app_id).trim(),
      wechat_apiv3_key:
        body.wechat_apiv3_key !== undefined && body.wechat_apiv3_key !== "******"
          ? String(body.wechat_apiv3_key).trim()
          : cur.wechat_apiv3_key,
      wechat_key_path: String(body.wechat_key_path ?? cur.wechat_key_path).trim(),
    };
    if (!isWechatPlatformConfigComplete(merged)) {
      return jsonErr("启用平台微信支付前请填写商户号、AppID、APIv3 密钥，并确保证书文件存在");
    }
  }

  const next = await upsertPlatformPaymentConfig(pool, {
    wechat_enabled: body.wechat_enabled as boolean | undefined,
    wechat_mch_id: body.wechat_mch_id as string | undefined,
    wechat_app_id: body.wechat_app_id as string | undefined,
    wechat_apiv3_key: body.wechat_apiv3_key as string | undefined,
    wechat_cert_serial_no: body.wechat_cert_serial_no as string | undefined,
    wechat_key_path: body.wechat_key_path as string | undefined,
    wechat_cert_path: body.wechat_cert_path as string | undefined,
    wechat_notify_url: body.wechat_notify_url as string | undefined,
    alipay_enabled: body.alipay_enabled as boolean | undefined,
    alipay_app_id: body.alipay_app_id as string | undefined,
    alipay_private_key: body.alipay_private_key as string | undefined,
    alipay_public_key: body.alipay_public_key as string | undefined,
  });

  return withAdminActivity(jsonOk({ config: toPublicPlatformPaymentConfig(next), message: "支付配置已保存" }));
}
