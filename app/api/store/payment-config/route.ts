import { NextRequest } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import {
  getStorePaymentConfig,
  isStoreWechatConfigComplete,
  toPublicStorePaymentConfig,
  upsertStorePaymentConfig,
} from "@/lib/store-payment-config";
import { defaultStoreCertPaths } from "@/lib/wechat-pay/store-cert-storage";

function parseStoreId(req: NextRequest, body?: Record<string, unknown>): string {
  const fromQuery = req.nextUrl.searchParams.get("storeId")?.trim();
  if (fromQuery) return fromQuery;
  if (body?.storeId) return String(body.storeId).trim();
  return "";
}

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const storeId = parseStoreId(req);
  if (!storeId) return jsonErr("缺少 storeId");

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "无权访问", 403);
  }

  const cfg = await getStorePaymentConfig(pool, storeId);
  return jsonOk({ config: toPublicStorePaymentConfig(cfg, storeId) });
}

export async function PUT(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const storeId = parseStoreId(req, body);
  if (!storeId) return jsonErr("缺少 storeId");

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "无权访问", 403);
  }

  const cur = await getStorePaymentConfig(pool, storeId);

  if (body.wechat_micropay_enabled === true) {
    const defaults = defaultStoreCertPaths(storeId);
    const merged = {
      store_id: storeId,
      wechat_mch_id: String(body.wechat_mch_id ?? cur?.wechat_mch_id ?? "").trim(),
      wechat_apiv3_key:
        body.wechat_apiv3_key !== undefined && body.wechat_apiv3_key !== "******"
          ? String(body.wechat_apiv3_key).trim()
          : (cur?.wechat_apiv3_key ?? ""),
      wechat_key_path: String(body.wechat_key_path ?? cur?.wechat_key_path ?? defaults.keyPath).trim(),
    };
    if (!isStoreWechatConfigComplete(merged)) {
      return jsonErr("启用微信付款码前请填写商户号、APIv3 密钥，并上传商户私钥（.pem）");
    }
  }

  const next = await upsertStorePaymentConfig(pool, storeId, {
    wechat_micropay_enabled: body.wechat_micropay_enabled as boolean | undefined,
    wechat_mch_id: body.wechat_mch_id as string | undefined,
    wechat_app_id: body.wechat_app_id as string | undefined,
    wechat_apiv3_key: body.wechat_apiv3_key as string | undefined,
    wechat_cert_serial_no: body.wechat_cert_serial_no as string | undefined,
    wechat_key_path: body.wechat_key_path as string | undefined,
    wechat_cert_path: body.wechat_cert_path as string | undefined,
    wechat_notify_url: body.wechat_notify_url as string | undefined,
    alipay_enabled: body.alipay_enabled as boolean | undefined,
    alipay_app_id: body.alipay_app_id as string | undefined,
  });

  return jsonOk({ config: toPublicStorePaymentConfig(next, storeId), message: "门店支付配置已保存" });
}
