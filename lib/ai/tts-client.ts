import type { AiProviderRow } from "./types";
import { getSecretKey } from "./credential-schema";
import { fetchBaiduAccessToken } from "./baidu-token";
import {
  parseVoiceLibrary,
  normalizeBaiduTtsFields,
  voiceVolMax,
} from "./baidu-tts-voices";
import { safeOutboundFetch, type OutboundUrlPolicy } from "@/lib/security/outbound-url";

const TTS_ALLOWED_HOSTS = ["tsn.baidu.com", "vop.baidu.com"] as const;
function ttsUrlPolicy(): OutboundUrlPolicy {
  return { service: "tts", allowedHosts: [...TTS_ALLOWED_HOSTS] };
}

export type TtsInvokeParams = {
  text: string;
  cuid?: string;
};

export type TtsInvokeResult = {
  audio: Buffer;
  contentType: string;
};

function readTtsNumber(extra: Record<string, unknown>, key: string, fallback: number): number {
  const n = Number(extra[key]);
  return Number.isFinite(n) ? n : fallback;
}

export async function invokeTts(provider: AiProviderRow, params: TtsInvokeParams): Promise<TtsInvokeResult> {
  const text = params.text.trim();
  if (!text) throw new Error("合成文本不能为空");
  if (text.length > 512) throw new Error("单次合成文本过长，请分段播报");

  if (provider.template_key === "baidu_tts") {
    return invokeBaiduTts(provider, params);
  }
  throw new Error(`不支持的语音合成模板：${provider.template_key}`);
}

async function invokeBaiduTts(provider: AiProviderRow, params: TtsInvokeParams): Promise<TtsInvokeResult> {
  const secretKey = getSecretKey(provider.extra_config);
  if (!provider.api_key.trim() || !secretKey) {
    throw new Error("请配置百度语音合成的 API Key 与 Secret Key");
  }
  const token = await fetchBaiduAccessToken(provider.api_key.trim(), secretKey);
  const normalized = normalizeBaiduTtsFields(provider.model_name, provider.extra_config ?? {});
  const extra = normalized.extra_config;
  const library = parseVoiceLibrary(extra.voice_library);
  const spd = readTtsNumber(extra, "spd", 5);
  const pit = readTtsNumber(extra, "pit", 5);
  const volRaw = readTtsNumber(extra, "vol", 5);
  const volMax = voiceVolMax(library);
  const vol = Math.min(volMax, Math.max(0, volRaw));
  const per = Number(normalized.model_name);
  if (!Number.isFinite(per)) {
    throw new Error("发音人 per 配置无效");
  }
  const aue = readTtsNumber(extra, "aue", 3);
  const cuid = String(params.cuid ?? extra.cuid ?? "voiceila").slice(0, 60);

  const tex = encodeURIComponent(encodeURIComponent(params.text));
  const url = provider.api_url.trim() || "https://tsn.baidu.com/text2audio";
  const body =
    `tex=${tex}&tok=${encodeURIComponent(token)}&cuid=${encodeURIComponent(cuid)}` +
    `&ctp=1&lan=zh&spd=${spd}&pit=${pit}&vol=${vol}&per=${per}&aue=${aue}`;

  const res = await safeOutboundFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(60_000),
  }, ttsUrlPolicy());

  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("audio")) {
    const buf = Buffer.from(await res.arrayBuffer());
    return {
      audio: buf,
      contentType: contentType.split(";")[0]?.trim() || "audio/mp3",
    };
  }

  const errText = await res.text();
  try {
    const j = JSON.parse(errText) as { err_msg?: string; err_no?: number };
    throw new Error(j.err_msg ?? `百度语音合成失败 (${j.err_no ?? res.status})`);
  } catch (e) {
    if (e instanceof Error && e.message.includes("百度")) throw e;
    throw new Error(`百度语音合成失败 ${res.status}：${errText.slice(0, 200)}`);
  }
}
