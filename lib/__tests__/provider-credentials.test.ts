import { describe, expect, it, vi, afterEach } from "vitest";
import { resolveProviderApiKey, resolveProviderSecretKey } from "@/lib/ai/provider-credentials";
import type { AiProviderRow } from "@/lib/ai/types";

function makeProvider(templateKey: string, apiKey = "", extra: Record<string, unknown> = {}): AiProviderRow {
  return {
    id: "test",
    name: "test",
    provider_type: "llm",
    version_tag: "",
    template_key: templateKey,
    api_url: "https://example.com",
    api_key: apiKey,
    model_name: "model",
    auth_type: "bearer",
    temperature: 0,
    ocr_prompt: "",
    struct_prompt: "",
    extra_config: extra,
    is_enabled: true,
    is_system: false,
    sort_order: 0,
    merchant_id: null,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("resolveProviderApiKey (Task 4)", () => {
  it.each([
    ["doubao_ocr", "ARK_API_KEY"],
    ["qianfan_llm", "QIANFAN_API_KEY"],
    ["deepseek_llm", "DEEPSEEK_API_KEY"],
    ["baidu_tts", "BAIDU_API_KEY"],
  ])("uses only %s credential source", (templateKey, allowedEnv) => {
    vi.stubEnv("ARK_API_KEY", "ark-key");
    vi.stubEnv("QIANFAN_API_KEY", "qianfan-key");
    vi.stubEnv("DEEPSEEK_API_KEY", "deepseek-key");
    vi.stubEnv("BAIDU_API_KEY", "baidu-key");
    vi.stubEnv("ALI_DASHSCOPE_API_KEY", "ali-key");

    const provider = makeProvider(templateKey);
    const result = resolveProviderApiKey(provider);
    const expected = process.env[allowedEnv];
    expect(result).toBe(expected);
  });

  it("does not inherit ALI_DASHSCOPE_API_KEY for unknown/custom provider", () => {
    vi.stubEnv("ALI_DASHSCOPE_API_KEY", "should-not-leak");
    const provider = makeProvider("custom");
    expect(resolveProviderApiKey(provider)).toBe("");
  });

  it("does not inherit ARK_API_KEY for deepseek provider", () => {
    vi.stubEnv("ARK_API_KEY", "ark-key");
    vi.stubEnv("DEEPSEEK_API_KEY", "deepseek-key");
    const provider = makeProvider("deepseek_llm");
    expect(resolveProviderApiKey(provider)).toBe("deepseek-key");
  });

  it("prefers database api_key over env", () => {
    vi.stubEnv("ARK_API_KEY", "env-key");
    const provider = makeProvider("doubao_ocr", "db-key");
    expect(resolveProviderApiKey(provider)).toBe("db-key");
  });

  it("returns empty for unknown template with no api_key", () => {
    const provider = makeProvider("some_unknown_template");
    expect(resolveProviderApiKey(provider)).toBe("");
  });

  it("qwen_llm uses ALI_DASHSCOPE_API_KEY only", () => {
    vi.stubEnv("ALI_DASHSCOPE_API_KEY", "qwen-key");
    vi.stubEnv("DEEPSEEK_API_KEY", "should-not-leak");
    const provider = makeProvider("qwen_llm");
    expect(resolveProviderApiKey(provider)).toBe("qwen-key");
  });
});

describe("resolveProviderSecretKey (Task 4)", () => {
  it("reads secret_key from extra_config", () => {
    const provider = makeProvider("baidu_ocr", "api-key", { secret_key: "secret-from-db" });
    expect(resolveProviderSecretKey(provider)).toBe("secret-from-db");
  });

  it("falls back to BAIDU_SECRET_KEY for baidu_ocr", () => {
    vi.stubEnv("BAIDU_SECRET_KEY", "baidu-secret");
    const provider = makeProvider("baidu_ocr", "api-key");
    expect(resolveProviderSecretKey(provider)).toBe("baidu-secret");
  });

  it("does not fall back for unknown template", () => {
    vi.stubEnv("BAIDU_SECRET_KEY", "should-not-leak");
    const provider = makeProvider("custom", "api-key");
    expect(resolveProviderSecretKey(provider)).toBe("");
  });

  it("falls back to TENCENT_SECRET_KEY for tencent_ocr", () => {
    vi.stubEnv("TENCENT_SECRET_KEY", "tencent-secret");
    const provider = makeProvider("tencent_ocr", "secretId");
    expect(resolveProviderSecretKey(provider)).toBe("tencent-secret");
  });
});
