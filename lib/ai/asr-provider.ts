import type { AiProviderRow } from "./types";
import { getSecretKey } from "./credential-schema";

export type AsrInteractionMode = "realtime" | "batch";

export type EffectiveAsrConfig = {
  provider: AiProviderRow;
  templateKey: string;
  interactionMode: AsrInteractionMode;
  appId?: string;
  language?: string;
  accent?: string;
};

export function getAsrInteractionMode(provider: AiProviderRow): AsrInteractionMode {
  const mode = String(provider.extra_config?.interaction_mode ?? "").trim().toLowerCase();
  if (mode === "realtime") return "realtime";
  if (provider.template_key === "xfyun_iat_realtime") return "realtime";
  return "batch";
}

export function buildEffectiveAsrConfig(provider: AiProviderRow): EffectiveAsrConfig {
  const extra = provider.extra_config ?? {};
  return {
    provider,
    templateKey: provider.template_key,
    interactionMode: getAsrInteractionMode(provider),
    appId: String(extra.app_id ?? "").trim() || undefined,
    language: String(extra.language ?? provider.model_name ?? "zh_cn").trim() || "zh_cn",
    accent: String(extra.accent ?? "mandarin").trim() || "mandarin",
  };
}

export function getXfyunAsrCredentials(provider: AiProviderRow): {
  apiKey: string;
  apiSecret: string;
  appId: string;
} {
  const apiKey = provider.api_key.trim();
  const apiSecret = getSecretKey(provider.extra_config);
  const appId = String(provider.extra_config?.app_id ?? "").trim();
  return { apiKey, apiSecret, appId };
}

export function isBaiduAsrProvider(provider: AiProviderRow): boolean {
  return (
    provider.template_key === "baidu_asr" ||
    (provider.provider_type === "asr" && provider.api_url.includes("baidu"))
  );
}

export function isXfyunAsrProvider(provider: AiProviderRow): boolean {
  return provider.template_key === "xfyun_asr_batch" || provider.template_key === "xfyun_iat_realtime";
}

/** 当前 ASR 服务商密钥是否齐全（不全则不应直接调用） */
export function asrCredentialsReady(provider: AiProviderRow): boolean {
  if (isXfyunAsrProvider(provider)) {
    const { apiKey, apiSecret, appId } = getXfyunAsrCredentials(provider);
    return Boolean(apiKey && apiSecret && appId);
  }
  if (isBaiduAsrProvider(provider) || provider.template_key === "baidu_asr") {
    return Boolean(provider.api_key.trim() && getSecretKey(provider.extra_config));
  }
  return Boolean(provider.api_key.trim());
}

/** 从候选里挑第一个密钥齐全的 ASR；百度 TTS 可合成伪 ASR */
export function pickUsableAsrProvider(
  primary: AiProviderRow | null,
  alternatives: AiProviderRow[],
  baiduTts: AiProviderRow | null
): AiProviderRow | null {
  if (primary && primary.provider_type === "asr" && asrCredentialsReady(primary)) {
    return primary;
  }

  for (const alt of alternatives) {
    if (alt.provider_type !== "asr") continue;
    if (primary && alt.id === primary.id) continue;
    if (asrCredentialsReady(alt)) return alt;
  }

  if (
    baiduTts &&
    baiduTts.template_key === "baidu_tts" &&
    baiduTts.api_key.trim() &&
    getSecretKey(baiduTts.extra_config)
  ) {
    return {
      ...baiduTts,
      provider_type: "asr",
      template_key: "baidu_asr",
      api_url: "https://vop.baidu.com/pro_api",
      extra_config: { ...baiduTts.extra_config, interaction_mode: "batch" },
    };
  }

  return null;
}
