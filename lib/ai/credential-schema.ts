/** 各模板所需鉴权字段（api_key 存主列，secret_key 存 extra_config） */
export type CredentialFieldDef = {
  /** api_key | secret_key */
  storage: "api_key" | "secret_key";
  label: string;
  placeholder: string;
  required: boolean;
};

export type TemplateUiMode = {
  /** 是否展示接口 URL、鉴权方式、模型名称（自定义模板才展示） */
  showAdvanced: boolean;
  credentialFields: CredentialFieldDef[];
  credentialHint?: string;
};

const NONE: TemplateUiMode = { showAdvanced: false, credentialFields: [] };

const API_KEY_ONLY: TemplateUiMode = {
  showAdvanced: false,
  credentialFields: [{ storage: "api_key", label: "API Key", placeholder: "请输入 API Key", required: true }],
};

const BAIDU_PAIR: TemplateUiMode = {
  showAdvanced: false,
  credentialFields: [
    { storage: "api_key", label: "API Key", placeholder: "百度控制台 API Key", required: true },
    { storage: "secret_key", label: "Secret Key", placeholder: "百度控制台 Secret Key", required: true },
  ],
  credentialHint: "通过 API Key + Secret Key 换取 access_token 后调用 OCR",
};

const TENCENT_PAIR: TemplateUiMode = {
  showAdvanced: false,
  credentialFields: [
    { storage: "api_key", label: "SecretId", placeholder: "腾讯云 SecretId", required: true },
    { storage: "secret_key", label: "SecretKey", placeholder: "腾讯云 SecretKey", required: true },
  ],
  credentialHint: "使用 TC3-HMAC-SHA256 签名调用腾讯云 OCR",
};

const ALIYUN_KEY: TemplateUiMode = {
  showAdvanced: false,
  credentialFields: [{ storage: "api_key", label: "API Key", placeholder: "阿里云 OCR API Key", required: true }],
  credentialHint: "请求头 Authorization: Api-Key ${api_key}",
};

const TEMPLATE_UI: Record<string, TemplateUiMode> = {
  paddle_offline: NONE,
  aliyun_ocr: ALIYUN_KEY,
  baidu_ocr: BAIDU_PAIR,
  tencent_ocr: TENCENT_PAIR,
  doubao_ocr: {
    showAdvanced: false,
    credentialFields: [
      {
        storage: "api_key",
        label: "API Key",
        placeholder: "火山方舟 API Key（可留空，改用 DOUBAO_API_KEY / ARK_API_KEY）",
        required: false,
      },
    ],
    credentialHint:
      "豆包视觉 OCR：通过 Chat API 识图提取文字。可选填推理接入点 ep-…。选模型后名称自动为「豆包OCR-模型名」",
  },
  qwen_llm: API_KEY_ONLY,
  deepseek_llm: {
    showAdvanced: false,
    credentialFields: [
      {
        storage: "api_key",
        label: "API Key",
        placeholder: "DeepSeek API Key（可留空，改用环境变量 DEEPSEEK_API_KEY）",
        required: false,
      },
    ],
    credentialHint: "DeepSeek 官方 Chat API（https://api.deepseek.com），用于结构化解析等 LLM 任务，不支持图片 OCR",
  },
  doubao_llm: API_KEY_ONLY,
  doubao_vision_llm: {
    showAdvanced: false,
    credentialFields: [
      {
        storage: "api_key",
        label: "API Key",
        placeholder: "火山方舟 API Key（可留空，改用 DOUBAO_API_KEY / ARK_API_KEY）",
        required: false,
      },
    ],
    credentialHint:
      "火山方舟 Chat API（OpenAI 兼容）。可选填推理接入点 ep-…（优先于模型 ID）。创建时选模型，名称自动为「豆包-模型名」",
  },
  qianfan_llm: {
    showAdvanced: false,
    credentialFields: [
      {
        storage: "api_key",
        label: "API Key",
        placeholder: "千帆 API Key（bce-v3/ALTAK-…；可留空改用 QIANFAN_API_KEY）",
        required: false,
      },
    ],
    credentialHint:
      "百度千帆 OpenAI 兼容接口；控制台创建 API Key 后 Bearer 鉴权。创建服务商时请选择下方模型，名称将自动设为「百度千帆-模型名」",
  },
  wenxin_llm: BAIDU_PAIR,
  hunyuan_llm: API_KEY_ONLY,
  baidu_tts: {
    ...BAIDU_PAIR,
    credentialHint: "百度语音技术短文本在线合成，使用 API Key + Secret Key 换取 token 后调用 text2audio",
  },
  baidu_asr: {
    ...BAIDU_PAIR,
    credentialHint: "百度语音识别（录后识别），与 TTS 共用 API Key + Secret Key",
  },
  xfyun_iat_realtime: {
    showAdvanced: false,
    credentialFields: [
      { storage: "api_key", label: "APIKey", placeholder: "讯飞控制台 APIKey", required: true },
      { storage: "secret_key", label: "APISecret", placeholder: "讯飞控制台 APISecret", required: true },
    ],
    credentialHint: "讯飞语音听写 WebSocket；还需在扩展配置填写 app_id（APPID）",
  },
  xfyun_asr_batch: {
    showAdvanced: false,
    credentialFields: [
      { storage: "api_key", label: "APIKey", placeholder: "讯飞控制台 APIKey", required: true },
      { storage: "secret_key", label: "APISecret", placeholder: "讯飞控制台 APISecret", required: true },
    ],
    credentialHint: "讯飞语音转写 WebAPI（录后识别）；还需在扩展配置填写 app_id（APPID）",
  },
  custom: {
    showAdvanced: true,
    credentialFields: [{ storage: "api_key", label: "API Key / Token", placeholder: "可选", required: false }],
  },
};

export function getTemplateUi(templateKey: string): TemplateUiMode {
  return TEMPLATE_UI[templateKey] ?? TEMPLATE_UI.custom;
}

export function getSecretKey(extra: Record<string, unknown> | undefined): string {
  return String(extra?.secret_key ?? "").trim();
}

export function maskProviderCredentials<T extends { api_key?: string; extra_config?: Record<string, unknown> }>(
  row: T,
  isAdmin: boolean
): T {
  if (isAdmin) return row;
  const extra = { ...(row.extra_config ?? {}) };
  if (extra.secret_key) extra.secret_key = "******";
  return {
    ...row,
    api_key: row.api_key ? "******" : "",
    extra_config: extra,
  };
}

export function mergeExtraConfigOnUpdate(
  incoming: Record<string, unknown> | undefined,
  existing: Record<string, unknown> | undefined
): Record<string, unknown> {
  const base = { ...(existing ?? {}) };
  if (!incoming) return base;
  for (const [k, v] of Object.entries(incoming)) {
    if (k === "secret_key" && (v === "******" || v === "")) continue;
    base[k] = v;
  }
  return base;
}

export function validateCredentials(templateKey: string, apiKey: string, extra: Record<string, unknown>): string | null {
  const ui = getTemplateUi(templateKey);
  for (const f of ui.credentialFields) {
    const val = f.storage === "api_key" ? apiKey : getSecretKey(extra);
    if (f.required && !val.trim()) return `请填写${f.label}`;
  }
  return null;
}
