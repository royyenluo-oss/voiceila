import type { AiProviderRow } from "./types";
import { getSecretKey } from "./credential-schema";

/**
 * 每个 provider 模板允许的环境变量回退。
 * 未知/自定义模板不在此映射中，必须显式配置 provider.api_key。
 */
const TEMPLATE_API_KEY_ENV: Record<string, string> = {
  doubao_ocr: "ARK_API_KEY",
  doubao_llm: "ARK_API_KEY",
  doubao_vision_llm: "ARK_API_KEY",
  deepseek_llm: "DEEPSEEK_API_KEY",
  qianfan_llm: "QIANFAN_API_KEY",
  qwen_llm: "ALI_DASHSCOPE_API_KEY",
  baidu_ocr: "BAIDU_API_KEY",
  baidu_tts: "BAIDU_API_KEY",
  baidu_asr: "BAIDU_API_KEY",
  wenxin_llm: "BAIDU_API_KEY",
  hunyuan_llm: "HUNYUAN_API_KEY",
};

const TEMPLATE_SECRET_KEY_ENV: Record<string, string> = {
  baidu_ocr: "BAIDU_SECRET_KEY",
  baidu_tts: "BAIDU_SECRET_KEY",
  baidu_asr: "BAIDU_SECRET_KEY",
  wenxin_llm: "BAIDU_SECRET_KEY",
  tencent_ocr: "TENCENT_SECRET_KEY",
};

/**
 * 解析 provider API Key：优先数据库字段，仅当模板有文档化环境变量时回退。
 * 未知/自定义 provider 不回退到任何全局环境变量。
 */
export function resolveProviderApiKey(provider: AiProviderRow): string {
  const direct = provider.api_key.trim();
  if (direct) return direct;

  const envVar = TEMPLATE_API_KEY_ENV[provider.template_key];
  if (envVar) {
    return process.env[envVar]?.trim() ?? "";
  }

  return "";
}

/**
 * 解析 provider Secret Key：优先 extra_config.secret_key，
 * 仅当模板有文档化环境变量时回退。
 */
export function resolveProviderSecretKey(provider: AiProviderRow): string {
  const direct = getSecretKey(provider.extra_config);
  if (direct) return direct;

  const envVar = TEMPLATE_SECRET_KEY_ENV[provider.template_key];
  if (envVar) {
    return process.env[envVar]?.trim() ?? "";
  }

  return "";
}
