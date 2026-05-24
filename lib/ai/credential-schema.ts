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
  qwen_llm: API_KEY_ONLY,
  deepseek_llm: API_KEY_ONLY,
  doubao_llm: API_KEY_ONLY,
  wenxin_llm: BAIDU_PAIR,
  hunyuan_llm: API_KEY_ONLY,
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
