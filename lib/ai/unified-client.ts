import { buildAuthHeaders } from "./auth-headers";
import type { AiProviderRow } from "./types";
import { getSecretKey } from "./credential-schema";
import { forwardImageToPaddleOcr, type PaddleOcrResult } from "@/lib/paddle-local-ocr";
import { callTencentOcrApi } from "./tencent-ocr";

async function fetchBaiduAccessToken(apiKey: string, secretKey: string): Promise<string> {
  const url = `https://aip.baidubce.com/oauth/2.0/token?grant_type=client_credentials&client_id=${encodeURIComponent(apiKey)}&client_secret=${encodeURIComponent(secretKey)}`;
  const res = await fetch(url, { method: "POST", signal: AbortSignal.timeout(30_000) });
  const j = (await res.json()) as { access_token?: string; error_description?: string };
  if (!res.ok || !j.access_token) {
    throw new Error(j.error_description ?? `百度 Token 获取失败 ${res.status}`);
  }
  return j.access_token;
}

async function invokeBaiduOcr(provider: AiProviderRow, file: File, timeoutMs: number): Promise<PaddleOcrResult> {
  const secretKey = getSecretKey(provider.extra_config);
  if (!provider.api_key.trim() || !secretKey) {
    throw new Error("请配置百度 OCR 的 API Key 与 Secret Key");
  }
  const token = await fetchBaiduAccessToken(provider.api_key, secretKey);
  const buf = Buffer.from(await file.arrayBuffer());
  const base64 = buf.toString("base64");
  const url = `${provider.api_url}?access_token=${encodeURIComponent(token)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `image=${encodeURIComponent(base64)}`,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = (await res.json()) as { words_result?: { words: string }[]; error_msg?: string };
  if (!res.ok || j.error_msg) throw new Error(j.error_msg ?? `百度 OCR 失败 ${res.status}`);
  const lines = (j.words_result ?? []).map((w, i) => ({ index: i + 1, text: w.words }));
  return { text: lines.map((l) => l.text).join("\n"), lines };
}

async function invokeTencentOcr(provider: AiProviderRow, file: File, timeoutMs: number): Promise<PaddleOcrResult> {
  const secretKey = getSecretKey(provider.extra_config);
  if (!provider.api_key.trim() || !secretKey) {
    throw new Error("请配置腾讯云 SecretId 与 SecretKey");
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const imageBase64 = buf.toString("base64");
  const action = provider.model_name || "GeneralAccurateOCR";
  const resp = await callTencentOcrApi({
    secretId: provider.api_key,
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
  const apiKey = provider.api_key.trim();
  if (!apiKey) throw new Error("请配置阿里云 OCR API Key");

  const buf = Buffer.from(await file.arrayBuffer());
  const base64 = buf.toString("base64");
  const url = provider.api_url || "https://ocr-api.cn-hangzhou.aliyuncs.com/";

  const res = await fetch(url, {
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
  });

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

export async function invokeOcr(provider: AiProviderRow, file: File, timeoutMs = 180_000): Promise<PaddleOcrResult> {
  if (provider.template_key === "paddle_offline" || provider.auth_type === "none") {
    const base = provider.api_url.replace(/\/api\/ocr\/?$/, "").replace(/\/$/, "");
    return forwardImageToPaddleOcr(file, base || "http://127.0.0.1:8000", timeoutMs);
  }
  if (provider.template_key === "baidu_ocr") return invokeBaiduOcr(provider, file, timeoutMs);
  if (provider.template_key === "tencent_ocr") return invokeTencentOcr(provider, file, timeoutMs);
  if (provider.template_key === "aliyun_ocr") return invokeAliyunOcr(provider, file, timeoutMs);

  const fd = new FormData();
  fd.append("file", file, file.name || "upload.jpg");
  const headers = buildAuthHeaders(provider.auth_type, provider.api_key);
  const res = await fetch(provider.api_url, {
    method: "POST",
    headers,
    body: fd,
    signal: AbortSignal.timeout(timeoutMs),
  });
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
  const apiKey = provider.api_key.trim() || process.env.ALI_DASHSCOPE_API_KEY?.trim() || "";
  if (!apiKey && provider.template_key !== "wenxin_llm") throw new Error("未配置 LLM API Key");

  if (provider.template_key === "wenxin_llm") {
    const secretKey = getSecretKey(provider.extra_config);
    if (!apiKey || !secretKey) throw new Error("请配置文心一言 API Key 与 Secret Key");
    const token = await fetchBaiduAccessToken(apiKey, secretKey);
    const url = `${provider.api_url}?access_token=${encodeURIComponent(token)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [
          { role: "user", content: `${params.system}\n\n${params.user}` },
        ],
        temperature: Number(provider.temperature ?? 0.1),
      }),
      signal: AbortSignal.timeout(params.timeoutMs ?? 90_000),
    });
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

  const res = await fetch(provider.api_url, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: provider.model_name || "qwen-turbo",
      messages: [
        { role: "system", content: params.system },
        { role: "user", content: params.user },
      ],
      temperature: Number(provider.temperature ?? 0.1),
    }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 90_000),
  });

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
