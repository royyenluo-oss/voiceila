export type AiProviderType = "ocr" | "llm" | "tts" | "asr";
export type AiAuthType = "bearer" | "api-key" | "token" | "none";
export type AiConfigMode = "platform" | "merchant";

export type AiProviderRow = {
  id: string;
  name: string;
  provider_type: AiProviderType;
  version_tag: string;
  template_key: string;
  api_url: string;
  api_key: string;
  model_name: string;
  auth_type: AiAuthType;
  temperature: number;
  ocr_prompt: string;
  struct_prompt: string;
  extra_config: Record<string, unknown>;
  is_enabled: boolean;
  is_system: boolean;
  sort_order: number;
  merchant_id: string | null;
};

export type AiGlobalConfigRow = {
  id: number;
  ocr_provider_id: string | null;
  llm_provider_id: string | null;
  tts_provider_id: string | null;
  asr_provider_id: string | null;
  config_mode: AiConfigMode;
  merchant_allowed_ocr_ids: string[];
  merchant_allowed_llm_ids: string[];
  merchant_allowed_tts_ids: string[];
  merchant_allowed_asr_ids: string[];
  auto_failover_enabled: boolean;
};

export type EffectiveAiEngines = {
  ocr: AiProviderRow;
  llm: AiProviderRow;
  tts: AiProviderRow | null;
  asr: AiProviderRow | null;
  configMode: AiConfigMode;
};
