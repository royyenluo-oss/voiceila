/** 火山方舟豆包视觉/多模态模型（model 参数可为 Model ID 或推理接入点 ep-…） */
export type DoubaoModelOption = {
  id: string;
  label: string;
  /** 服务商展示名：豆包-{shortLabel} */
  shortLabel: string;
  group: string;
};

export const DOUBAO_VISION_LLM_API_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions";

export const DOUBAO_VISION_LLM_MODELS: DoubaoModelOption[] = [
  {
    id: "doubao-1-5-vision-pro-32k-250115",
    label: "Doubao 1.5 Vision Pro 32K",
    shortLabel: "Doubao-1.5-Vision-Pro",
    group: "豆包 1.5 视觉",
  },
  {
    id: "doubao-seed-1-6-vision-250815",
    label: "Doubao Seed 1.6 Vision",
    shortLabel: "Doubao-Seed-1.6-Vision",
    group: "豆包 Seed 视觉",
  },
];

export const DEFAULT_DOUBAO_VISION_MODEL =
  DOUBAO_VISION_LLM_MODELS.find((m) => m.id === "doubao-1-5-vision-pro-32k-250115") ?? DOUBAO_VISION_LLM_MODELS[0];

export function doubaoProviderDisplayName(shortLabel: string): string {
  return `豆包-${shortLabel}`;
}

export function findDoubaoVisionModel(modelId: string): DoubaoModelOption | undefined {
  const id = modelId.trim();
  return DOUBAO_VISION_LLM_MODELS.find((m) => m.id === id);
}

export function resolveDoubaoVisionModel(modelId: string): DoubaoModelOption {
  return findDoubaoVisionModel(modelId) ?? DEFAULT_DOUBAO_VISION_MODEL;
}

/** 优先使用 extra_config.endpoint_id（ep-…），否则用 model_name */
export function resolveDoubaoInvokeModel(modelName: string, extra?: Record<string, unknown>): string {
  const endpoint = String(extra?.endpoint_id ?? "").trim();
  if (endpoint) return endpoint;
  const model = modelName.trim();
  return model || DEFAULT_DOUBAO_VISION_MODEL.id;
}

/** 豆包 OCR 复用视觉模型列表 */
export const DOUBAO_OCR_MODELS = DOUBAO_VISION_LLM_MODELS;
export const DEFAULT_DOUBAO_OCR_MODEL = DEFAULT_DOUBAO_VISION_MODEL;

export function doubaoOcrDisplayName(shortLabel: string): string {
  return `豆包OCR-${shortLabel}`;
}

export function findDoubaoOcrModel(modelId: string): DoubaoModelOption | undefined {
  return findDoubaoVisionModel(modelId);
}
