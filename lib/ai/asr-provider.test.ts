import { describe, expect, it } from "vitest";
import { asrCredentialsReady, pickUsableAsrProvider } from "./asr-provider";
import type { AiProviderRow } from "./types";

function base(partial: Partial<AiProviderRow>): AiProviderRow {
  return {
    id: "x",
    name: "t",
    provider_type: "asr",
    version_tag: "",
    template_key: "baidu_asr",
    api_url: "",
    api_key: "",
    model_name: "",
    auth_type: "api_key",
    temperature: 0,
    ocr_prompt: "",
    struct_prompt: "",
    extra_config: {},
    is_enabled: true,
    is_system: false,
    sort_order: 0,
    merchant_id: null,
    ...partial,
  };
}

describe("asr credentials", () => {
  it("rejects empty baidu asr", () => {
    expect(asrCredentialsReady(base({ template_key: "baidu_asr" }))).toBe(false);
  });

  it("accepts xfyun with key/secret/app", () => {
    expect(
      asrCredentialsReady(
        base({
          template_key: "xfyun_iat_realtime",
          api_key: "k",
          extra_config: { secret_key: "s", app_id: "a" },
        })
      )
    ).toBe(true);
  });

  it("skips broken primary and picks xfyun", () => {
    const broken = base({ id: "baidu", template_key: "baidu_asr", api_key: "" });
    const xfyun = base({
      id: "xf",
      template_key: "xfyun_asr_batch",
      api_key: "k",
      extra_config: { secret_key: "s", app_id: "app" },
    });
    const picked = pickUsableAsrProvider(broken, [broken, xfyun], null);
    expect(picked?.id).toBe("xf");
  });

  it("falls back to baidu tts keys", () => {
    const broken = base({ id: "baidu", template_key: "baidu_asr" });
    const tts = base({
      id: "tts",
      provider_type: "tts",
      template_key: "baidu_tts",
      api_key: "ak",
      extra_config: { secret_key: "sk" },
    });
    const picked = pickUsableAsrProvider(broken, [broken], tts);
    expect(picked?.template_key).toBe("baidu_asr");
    expect(picked?.api_key).toBe("ak");
  });
});
