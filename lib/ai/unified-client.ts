import { buildAuthHeaders } from "./auth-headers";
import type { AiProviderRow } from "./types";
import { DEFAULT_OCR_PROMPT } from "./templates";
import { resolveDoubaoInvokeModel } from "./doubao-models";
import { forwardImageToPaddleOcr, type PaddleOcrResult } from "@/lib/paddle-local-ocr";
import { callTencentOcrApi } from "./tencent-ocr";
import { safeOutboundFetch, type OutboundUrlPolicy } from "@/lib/security/outbound-url";
import { resolveProviderApiKey, resolveProviderSecretKey } from "./provider-credentials";

const AI_DEFAULT_HOSTS = [
  "aip.baidubce.com",
  "ocr-api.cn-hangzhou.aliyuncs.com",
  "ark.cn-beijing.volces.com",
  "dashscope.aliyuncs.com",
  "api.deepseek.com",
  "tsn.baidu.com",
  "vop.baidu.com",
  "ocr.tencentcloudapi.com",
] as const;

function aiUrlPolicy(): OutboundUrlPolicy {
  const extra = (process.env.VOICEILA_AI_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return { service: "ai", allowedHosts: [...AI_DEFAULT_HOSTS, ...extra] };
}

async function fetchBaiduAccessToken(apiKey: string, secretKey: string): Promise<string> {
  const url = `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${encodeURIComponent(apiKey)}&client_secret=${encodeURIComponent(secretKey)}`;
  const res = await safeOutboundFetch(url, { method: "POST", signal: AbortSignal.timeout(30_000) }, aiUrlPolicy());
  const j = (await res.json()) as { access_token?: string; error_description?: string };
  if (!res.ok || !j.access_token) {
    throw new Error(j.error_description ?? `百度 Token 获取失败 ${res.status}`);
  }
  return j.access_token;
}

async function invokeBaiduOcr(provider: AiProviderRow, file: File, timeoutMs: number): Promise<PaddleOcrResult> {
  const secretKey = resolveProviderSecretKey(provider);
  const apiKey = resolveProviderApiKey(provider);
  if (!apiKey || !secretKey) {
    throw new Error("请配置百度 OCR 的 API Key 与 Secret Key");
  }
  const token = await fetchBaiduAccessToken(apiKey, secretKey);
  const buf = Buffer.from(await file.arrayBuffer());
  const base64 = buf.toString("base64");
  const url = `${provider.api_url}?access_token=${encodeURIComponent(token)}`;
  const res = await safeOutboundFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `image=${encodeURIComponent(base64)}`,
    signal: AbortSignal.timeout(timeoutMs),
  }, aiUrlPolicy());
  const j = (await res.json()) as { words_result?: { words: string }[]; error_msg?: string };
  if (!res.ok || j.error_msg) throw new Error(j.error_msg ?? `百度 OCR 失败 ${res.status}`);
  const lines = (j.words_result ?? []).map((w, i) => ({ index: i + 1, text: w.words }));
  return { text: lines.map((l) => l.text).join("\n"), lines };
}

async function invokeTencentOcr(provider: AiProviderRow, file: File, timeoutMs: number): Promise<PaddleOcrResult> {
  const secretKey = resolveProviderSecretKey(provider);
  const apiKey = resolveProviderApiKey(provider);
  if (!apiKey || !secretKey) {
    throw new Error("请配置腾讯云 SecretId 与 SecretKey");
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const imageBase64 = buf.toString("base64");
  const action = provider.model_name || "GeneralAccurateOCR";
  const resp = await callTencentOcrApi({
    secretId: apiKey,
    secretKey,
    action,
    body: { ImageBase64: imageBase64 },
    timeoutMs,
  });
  const detections = (resp as { TextDetections?: { DetectedText: string }[] }).TextDetections ?? [];
  const lines = detections.map((d, i) => ({ index: i + 1, text: d.DetectedText }));
  return { text: lines.map((l) => l.text).join("\n"), lines };
}

async function invokeAliyunOcr(provider: AiProviderRow, file: File, timeoutMs: number): Promise<PaddleOcrResult> {
  const apiKey = resolveProviderApiKey(provider);
  if (!apiKey) throw new Error("请配置阿里云 OCR API Key");

  const buf = Buffer.from(await file.arrayBuffer());
  const base64 = buf.toString("base64");
  const url = provider.api_url || "https://ocr-api.cn-hangzhou.aliyuncs.com/";

  const res = await safeOutboundFetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...buildAuthHeaders("api-key", apiKey),
    },
    body: JSON.stringify({
      Type: provider.model_name || "Advanced",
      Body: base64,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  }, aiUrlPolicy());

  const raw = await res.text();
  if (!res.ok) throw new Error(`阿里云 OCR 失败 ${res.status}：${raw.slice(0, 300)}`);

  const j = JSON.parse(raw) as {
    Data?: { Content?: string; SubImages?: { BlockInfo?: { BlockDetails?: { BlockContent?: string }[] } }[] };
    Content?: string;
    Message?: string;
  };

  if (j.Message && !j.Data && !j.Content) throw new Error(j.Message);

  let text = j.Content ?? j.Data?.Content ?? "";
  if (!text && j.Data?.SubImages) {
    const parts: string[] = [];
    for (const sub of j.Data.SubImages) {
      for (const block of sub.BlockInfo?.BlockDetails ?? []) {
        if (block.BlockContent) parts.push(block.BlockContent);
      }
    }
    text = parts.join("\n");
  }
  if (!text.trim()) throw new Error("阿里云 OCR 未识别到文字");
  return {
    text,
    lines: text.split(/\r?\n/).filter(Boolean).map((line, i) => ({ index: i + 1, text: line })),
  };
}

function guessImageMimeType(file: File): string {
  const t = (file.type || "").trim().toLowerCase();
  if (t.startsWith("image/")) return t;
  const lower = (file.name || "").toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

async function invokeDoubaoOcr(provider: AiProviderRow, file: File, timeoutMs: number): Promise<PaddleOcrResult> {
  const apiKey = resolveProviderApiKey(provider);
  if (!apiKey) {
    throw new Error("未配置火山方舟 API Key（AI 服务商或环境变量 ARK_API_KEY）");
  }

  const model = resolveDoubaoInvokeModel(provider.model_name, provider.extra_config);
  const prompt = provider.ocr_prompt.trim() || DEFAULT_OCR_PROMPT;
  const buf = Buffer.from(await file.arrayBuffer());
  const dataUrl = `data:${guessImageMimeType(file)};base64,${buf.toString("base64")}`;
  const url = provider.api_url || "https://ark.cn-beijing.volces.com/api/v3/chat/completions";

  const res = await safeOutboundFetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: dataUrl } },
            { type: "text", text: prompt },
          ],
        },
      ],
      temperature: 0,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  }, aiUrlPolicy());

  const raw = await res.text();
  if (!res.ok) {
    let hint = raw.slice(0, 400);
    try {
      const j = JSON.parse(raw) as { error?: { message?: string } };
      if (j?.error?.message) hint = j.error.message;
    } catch {
      /* ignore */
    }
    throw new Error(`豆包 OCR 调用失败 ${res.status}：${hint}`);
  }

  let data: { choices?: { message?: { content?: string | unknown[] } }[] };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    throw new Error("豆包 OCR 返回非 JSON 响应");
  }

  const content = data.choices?.[0]?.message?.content;
  let text = "";
  if (typeof content === "string") text = content;
  else if (Array.isArray(content)) {
    text = content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part) {
          return String((part as { text?: string }).text ?? "");
        }
        return "";
      })
      .join("\n");
  }
  text = text.trim();
  if (!text) throw new Error("豆包 OCR 未识别到文字");
  return {
    text,
    lines: text.split(/\r?\n/).filter(Boolean).map((line, i) => ({ index: i + 1, text: line })),
  };
}

export async function invokeOcr(provider: AiProviderRow, file: File, timeoutMs = 180_000): Promise<PaddleOcrResult> {
  if (provider.template_key === "paddle_offline" || provider.auth_type === "none") {
    const base = provider.api_url.replace(/\/api\/ocr\/?$/, "").replace(/\/$/, "");
    return forwardImageToPaddleOcr(file, base || "http://127.0.0.1:8000", timeoutMs);
  }
  if (provider.template_key === "baidu_ocr") return invokeBaiduOcr(provider, file, timeoutMs);
  if (provider.template_key === "tencent_ocr") return invokeTencentOcr(provider, file, timeoutMs);
  if (provider.template_key === "aliyun_ocr") return invokeAliyunOcr(provider, file, timeoutMs);
  if (provider.template_key === "doubao_ocr") return invokeDoubaoOcr(provider, file, timeoutMs);

  const fd = new FormData();
  fd.append("file", file, file.name || "upload.jpg");
  const headers = buildAuthHeaders(provider.auth_type, provider.api_key);
  const res = await safeOutboundFetch(provider.api_url, {
    method: "POST",
    headers,
    body: fd,
    signal: AbortSignal.timeout(timeoutMs),
  }, aiUrlPolicy());
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`OCR 调用失败 ${res.status}${t ? `：${t.slice(0, 200)}` : ""}`);
  }
  const ct = res.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const j = (await res.json()) as Record<string, unknown>;
    const text =
      (typeof j.text === "string" && j.text) ||
      (typeof j.data === "string" && j.data) ||
      JSON.stringify(j);
    return {
      text,
      lines: text.split(/\r?\n/).filter(Boolean).map((line, i) => ({ index: i + 1, text: line })),
    };
  }
  const text = await res.text();
  return {
    text,
    lines: text.split(/\r?\n/).filter(Boolean).map((line, i) => ({ index: i + 1, text: line })),
  };
}

export async function invokeLlm(
  provider: AiProviderRow,
  params: { system: string; user: string; timeoutMs?: number }
): Promise<string> {
  const apiKey = resolveProviderApiKey(provider);
  if (!apiKey && provider.template_key !== "wenxin_llm") {
    const hints: Record<string, string> = {
      qianfan_llm: "未配置百度千帆 API Key（AI 服务商或环境变量 QIANFAN_API_KEY）",
      doubao_vision_llm: "未配置火山方舟 API Key（AI 服务商或环境变量 ARK_API_KEY）",
    };
    throw new Error(hints[provider.template_key] ?? "未配置 LLM API Key");
  }

  if (provider.template_key === "wenxin_llm") {
    const secretKey = resolveProviderSecretKey(provider);
    if (!apiKey || !secretKey) throw new Error("请配置文心一言 API Key 与 Secret Key");
    const token = await fetchBaiduAccessToken(apiKey, secretKey);
    const url = `${provider.api_url}?access_token=${encodeURIComponent(token)}`;
    const res = await safeOutboundFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: `${params.system}\n\n${params.user}` },
        ],
        temperature: Number(provider.temperature ?? 0.1),
      }),
      signal: AbortSignal.timeout(params.timeoutMs ?? 90_000),
    }, aiUrlPolicy());
    const raw = await res.text();
    if (!res.ok) throw new Error(`文心一言调用失败 ${res.status}：${raw.slice(0, 300)}`);
    const data = JSON.parse(raw) as { result?: string; error_msg?: string };
    if (data.error_msg) throw new Error(data.error_msg);
    if (!data.result) throw new Error("模型未返回文本内容");
    return data.result;
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...buildAuthHeaders(provider.auth_type, apiKey),
  };

  const model =
    provider.template_key === "doubao_vision_llm"
      ? resolveDoubaoInvokeModel(provider.model_name, provider.extra_config)
      : provider.model_name || "qwen-turbo";

  const res = await safeOutboundFetch(provider.api_url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: params.system },
        { role: "user", content: params.user },
      ],
      temperature: Number(provider.temperature ?? 0.1),
    }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 90_000),
  }, aiUrlPolicy());

  const raw = await res.text();
  if (!res.ok) {
    let hint = raw.slice(0, 400);
    try {
      const j = JSON.parse(raw) as { error?: { message?: string } };
      if (j?.error?.message) hint = j.error.message;
    } catch {
      /* ignore */
    }
    throw new Error(`LLM 调用失败 ${res.status}：${hint}`);
  }
  const data = JSON.parse(raw) as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("模型未返回文本内容");
  return content;
}
