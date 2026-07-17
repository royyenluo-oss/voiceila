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
  return provider.template_key === "baidu_asr" || provider.provider_type === "asr" && provider.api_url.includes("baidu");
}
