import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { resolveEffectiveAsr } from "@/lib/ai/resolve-config";
import { buildEffectiveAsrConfig, getXfyunAsrCredentials } from "@/lib/ai/asr-provider";
import { getSecretKey } from "@/lib/ai/credential-schema";
import { invokeBaiduAsr } from "@/lib/ai/asr-client";
import { invokeXfyunIatFromPcm } from "@/lib/ai/xfyun-iat-client";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { writeApiUsageLog } from "@/lib/platform/api-usage-log";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: { audioBase64?: string; format?: string; rate?: number };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const audioBase64 = String(body.audioBase64 ?? "").trim();
  if (!audioBase64) return jsonErr("缺少 audioBase64");

  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  const asr = await resolveEffectiveAsr(pool, merchant?.id ?? null);
  if (!asr) return jsonErr("未配置语音识别引擎，请在 AI 设置中选择 ASR", 503);

  const audio = Buffer.from(audioBase64, "base64");
  const format = body.format === "wav" ? "wav" : "pcm";
  const rate = Number(body.rate) || 16000;
  const cfg = buildEffectiveAsrConfig(asr);

  try {
    let text = "";
    let endpoint = asr.template_key;

    if (asr.template_key === "xfyun_asr_batch" || asr.template_key === "xfyun_iat_realtime") {
      const { apiKey, apiSecret, appId } = getXfyunAsrCredentials(asr);
      if (!apiKey || !apiSecret || !appId) {
        return jsonErr("讯飞语音识别未配置完整（需 APIKey / APISecret / APPID）", 503);
      }
      text = await invokeXfyunIatFromPcm({
        apiKey,
        apiSecret,
        appId,
        audio,
        language: cfg.language,
        accent: cfg.accent,
      });
      endpoint = "xfyun_iat";
    } else {
      const secretKey = getSecretKey(asr.extra_config);
      if (!asr.api_key.trim() || !secretKey) {
        return jsonErr("语音识别密钥未配置完整，请在员工后台 AI 设置中选择已配置的讯飞/百度 ASR", 503);
      }
      const out = await invokeBaiduAsr({
        apiKey: asr.api_key,
        secretKey,
        audio,
        format,
        rate,
        cuid: merchant?.id ?? userId,
        usePro: true,
      });
      text = out.text;
      endpoint = out.endpoint;
    }

    void writeApiUsageLog(pool, {
      serviceType: "asr",
      providerName: asr.name,
      providerId: asr.id,
      merchantId: merchant?.id ?? null,
      storeId: null,
      requestSummary: `asr:${endpoint}:${text.slice(0, 80)}`,
      status: "ok",
      metadata: { endpoint, bytes: audio.length, text: text.slice(0, 200), mode: cfg.interactionMode },
    });

    return jsonOk({ text, endpoint, mode: cfg.interactionMode });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "语音识别失败";
    void writeApiUsageLog(pool, {
      serviceType: "asr",
      providerName: asr.name,
      providerId: asr.id,
      merchantId: merchant?.id ?? null,
      storeId: null,
      requestSummary: "asr:error",
      status: "error",
      errorMessage: msg,
    });
    return jsonErr(msg, 502);
  }
}
