import type { AiAuthType, AiProviderType } from "./types";
import { DEFAULT_ASSISTANT_SCRIPTS } from "@/lib/merchant/assistant-defaults";

export const DEFAULT_OCR_PROMPT =
  "精准识别进销存单据图片内所有文字、数字、规格、价格、数量相关内容，完整保留原始排版与数据，不遗漏任何单据信息";

export const DEFAULT_STRUCT_PROMPT =
  "根据识别出的单据文本，标准化提取进销存核心字段，包含商品名称、规格型号、计量单位、采购数量、单品单价、合计总价、往来商户信息，字段规整输出结构化格式";

export type AiTemplateDef = {
  key: string;
  label: string;
  providerType: AiProviderType;
  apiUrl: string;
  authType: AiAuthType;
  modelName: string;
  ocrPrompt: string;
  structPrompt: string;
  extraConfig?: Record<string, unknown>;
};

export const AI_TEMPLATES: AiTemplateDef[] = [
  {
    key: "paddle_offline",
    label: "PaddleOCR 离线",
    providerType: "ocr",
    apiUrl: "http://127.0.0.1:8000/api/ocr",
    authType: "none",
    modelName: "",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "aliyun_ocr",
    label: "阿里通用 OCR",
    providerType: "ocr",
    apiUrl: "https://ocr-api.cn-hangzhou.aliyuncs.com/",
    authType: "api-key",
    modelName: "Advanced",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "baidu_ocr",
    label: "百度智能云 OCR",
    providerType: "ocr",
    apiUrl: "https://aip.baidubce.com/rest/2.0/ocr/v1/accurate_basic",
    authType: "bearer",
    modelName: "accurate_basic",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "tencent_ocr",
    label: "腾讯云 OCR",
    providerType: "ocr",
    apiUrl: "https://ocr.tencentcloudapi.com/",
    authType: "bearer",
    modelName: "GeneralAccurateOCR",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "doubao_ocr",
    label: "豆包 OCR",
    providerType: "ocr",
    apiUrl: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
    authType: "bearer",
    modelName: "doubao-1-5-vision-pro-32k-250115",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "qwen_llm",
    label: "通义千问 LLM",
    providerType: "llm",
    apiUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions",
    authType: "bearer",
    modelName: "qwen-turbo",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "deepseek_llm",
    label: "DeepSeek LLM",
    providerType: "llm",
    apiUrl: "https://api.deepseek.com/chat/completions",
    authType: "bearer",
    modelName: "deepseek-chat",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "doubao_llm",
    label: "字节豆包 LLM",
    providerType: "llm",
    apiUrl: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
    authType: "bearer",
    modelName: "doubao-pro-32k",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "doubao_vision_llm",
    label: "豆包 Vision LLM",
    providerType: "llm",
    apiUrl: "https://ark.cn-beijing.volces.com/api/v3/chat/completions",
    authType: "bearer",
    modelName: "doubao-1-5-vision-pro-32k-250115",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "qianfan_llm",
    label: "百度千帆 LLM",
    providerType: "llm",
    apiUrl: "https://qianfan.baidubce.com/v2/chat/completions",
    authType: "bearer",
    modelName: "ernie-4.5-turbo-128k",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "wenxin_llm",
    label: "文心一言 LLM",
    providerType: "llm",
    apiUrl: "https://aip.baidubce.com/rpc/2.0/ai_custom/v1/wenxinworkshop/chat/completions",
    authType: "bearer",
    modelName: "ernie-4.0-8k",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "hunyuan_llm",
    label: "腾讯混元 LLM",
    providerType: "llm",
    apiUrl: "https://api.hunyuan.cloud.tencent.com/v1/chat/completions",
    authType: "bearer",
    modelName: "hunyuan-lite",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "custom",
    label: "自定义通用接口",
    providerType: "llm",
    apiUrl: "",
    authType: "bearer",
    modelName: "",
    ocrPrompt: DEFAULT_OCR_PROMPT,
    structPrompt: DEFAULT_STRUCT_PROMPT,
  },
  {
    key: "baidu_tts",
    label: "百度短文本在线合成",
    providerType: "tts",
    apiUrl: "https://tsn.baidu.com/text2audio",
    authType: "token",
    modelName: "0",
    ocrPrompt: "",
    structPrompt: "",
    extraConfig: {
      spd: 5,
      pit: 5,
      vol: 5,
      per: 0,
      aue: 3,
      cuid: "voiceila",
      voice_library: "basic",
      assistant_scripts: DEFAULT_ASSISTANT_SCRIPTS,
    },
  },
  {
    key: "baidu_asr",
    label: "百度语音识别（录后识别）",
    providerType: "asr",
    apiUrl: "https://vop.baidu.com/pro_api",
    authType: "token",
    modelName: "1537",
    ocrPrompt: "",
    structPrompt: "",
    extraConfig: {
      interaction_mode: "batch",
      cuid: "voiceila-h5",
    },
  },
  {
    key: "xfyun_iat_realtime",
    label: "讯飞语音听写（实时出字）",
    providerType: "asr",
    apiUrl: "wss://iat-api.xfyun.cn/v2/iat",
    authType: "api-key",
    modelName: "zh_cn",
    ocrPrompt: "",
    structPrompt: "",
    extraConfig: {
      interaction_mode: "realtime",
      app_id: "",
      language: "zh_cn",
      accent: "mandarin",
    },
  },
  {
    key: "xfyun_asr_batch",
    label: "讯飞语音转写（录后识别）",
    providerType: "asr",
    apiUrl: "https://raasr.xfyun.cn/v2/api",
    authType: "api-key",
    modelName: "zh_cn",
    ocrPrompt: "",
    structPrompt: "",
    extraConfig: {
      interaction_mode: "batch",
      app_id: "",
      language: "zh_cn",
    },
  },
];

export function getTemplateByKey(key: string) {
  return AI_TEMPLATES.find((t) => t.key === key);
}
