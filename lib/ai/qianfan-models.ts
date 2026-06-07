/** 百度千帆文本生成模型（model 参数 = 接入点 ID，见官方模型列表） */
export type QianfanModelOption = {
  id: string;
  label: string;
  /** 用于服务商展示名：百度千帆-{shortLabel} */
  shortLabel: string;
  group: string;
};

export const QIANFAN_LLM_API_URL = "https://qianfan.baidubce.com/v2/chat/completions";

export const QIANFAN_LLM_MODELS: QianfanModelOption[] = [
  { id: "ernie-5.1", label: "ERNIE 5.1", shortLabel: "ERNIE5.1", group: "ERNIE 旗舰" },
  { id: "ernie-5.0", label: "ERNIE 5.0", shortLabel: "ERNIE5.0", group: "ERNIE 旗舰" },
  { id: "ernie-4.5-turbo-128k", label: "ERNIE 4.5 Turbo 128K", shortLabel: "ERNIE4.5-Turbo-128K", group: "ERNIE 旗舰" },
  { id: "ernie-4.5-turbo-32k", label: "ERNIE 4.5 Turbo 32K", shortLabel: "ERNIE4.5-Turbo-32K", group: "ERNIE 旗舰" },
  { id: "ernie-x1.1", label: "ERNIE X1.1", shortLabel: "ERNIE-X1.1", group: "ERNIE 深度思考" },
  { id: "ernie-x1-turbo-32k", label: "ERNIE X1 Turbo 32K", shortLabel: "ERNIE-X1-Turbo", group: "ERNIE 深度思考" },
  { id: "ernie-speed-pro-128k", label: "ERNIE Speed Pro 128K", shortLabel: "ERNIE-Speed", group: "ERNIE 主力" },
  { id: "ernie-lite-pro-128k", label: "ERNIE Lite Pro 128K", shortLabel: "ERNIE-Lite", group: "ERNIE 主力" },
  { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro", shortLabel: "DeepSeek-V4-Pro", group: "DeepSeek" },
  { id: "deepseek-v4-flash", label: "DeepSeek V4 Flash", shortLabel: "DeepSeek-V4-Flash", group: "DeepSeek" },
  { id: "deepseek-v3.2", label: "DeepSeek V3.2", shortLabel: "DeepSeek-V3.2", group: "DeepSeek" },
  { id: "deepseek-r1-250528", label: "DeepSeek R1", shortLabel: "DeepSeek-R1", group: "DeepSeek" },
  { id: "qwen3-235b-a22b-instruct-2507", label: "Qwen3 235B Instruct", shortLabel: "Qwen3-235B", group: "Qwen3" },
  { id: "qwen3-30b-a3b-instruct-2507", label: "Qwen3 30B Instruct", shortLabel: "Qwen3-30B", group: "Qwen3" },
];

export const DEFAULT_QIANFAN_MODEL = QIANFAN_LLM_MODELS.find((m) => m.id === "ernie-4.5-turbo-128k") ?? QIANFAN_LLM_MODELS[0];

export function qianfanProviderDisplayName(shortLabel: string): string {
  return `百度千帆-${shortLabel}`;
}

export function findQianfanModel(modelId: string): QianfanModelOption | undefined {
  const id = modelId.trim();
  return QIANFAN_LLM_MODELS.find((m) => m.id === id);
}

export function resolveQianfanModel(modelId: string): QianfanModelOption {
  return findQianfanModel(modelId) ?? DEFAULT_QIANFAN_MODEL;
}
