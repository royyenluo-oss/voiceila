import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { resolveEffectiveAsr } from "@/lib/ai/resolve-config";
import { buildEffectiveAsrConfig, getXfyunAsrCredentials } from "@/lib/ai/asr-provider";
import { buildXfyunIatWsUrl, defaultXfyunIatBusiness } from "@/lib/ai/xfyun-iat";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

/** 讯飞听写 WebSocket 鉴权（不下发 Secret，仅返回签名 URL + appId + business） */
export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  const asr = await resolveEffectiveAsr(pool, merchant?.id ?? null);
  if (!asr || asr.template_key !== "xfyun_iat_realtime") {
    return jsonErr("当前未启用讯飞实时听写引擎", 400);
  }

  const cfg = buildEffectiveAsrConfig(asr);
  const { apiKey, apiSecret, appId } = getXfyunAsrCredentials(asr);
  if (!apiKey || !apiSecret || !appId) {
    return jsonErr("讯飞 APIKey / APISecret / APPID 未配置完整", 503);
  }

  const wsUrl = buildXfyunIatWsUrl(apiKey, apiSecret);
  return jsonOk({
    wsUrl,
    appId,
    business: defaultXfyunIatBusiness({ language: cfg.language, accent: cfg.accent }),
  });
}
