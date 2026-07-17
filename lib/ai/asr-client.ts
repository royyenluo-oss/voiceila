import { fetchBaiduAccessToken } from "./baidu-token";

export type AsrInvokeParams = {
  apiKey: string;
  secretKey: string;
  audio: Buffer;
  format?: "pcm" | "wav";
  rate?: number;
  /** 默认 true：优先极速版 pro_api */
  usePro?: boolean;
  cuid?: string;
};

export type AsrInvokeResult = {
  text: string;
  endpoint: "pro" | "standard";
};

export async function invokeBaiduAsr(params: AsrInvokeParams): Promise<AsrInvokeResult> {
  const { apiKey, secretKey, audio } = params;
  if (!apiKey.trim() || !secretKey.trim()) {
    throw new Error("请配置百度语音识别的 API Key 与 Secret Key");
  }
  if (!audio.length) throw new Error("录音为空，请按住话筒说话");

  const token = await fetchBaiduAccessToken(apiKey.trim(), secretKey.trim());
  const format = params.format ?? "pcm";
  const rate = params.rate ?? 16000;
  const cuid = String(params.cuid ?? "voiceila-h5").slice(0, 60);
  const body = {
    format,
    rate,
    channel: 1,
    cuid,
    token,
    dev_pid: 1537,
    len: audio.length,
    speech: audio.toString("base64"),
  };

  const tryPro = params.usePro !== false;
  if (tryPro) {
    try {
      const text = await postAsr("https://vop.baidu.com/pro_api", body);
      return { text, endpoint: "pro" };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/quota|额度|权限|未开通|not found/i.test(msg)) {
        // 非权限问题可降级标准版
      }
    }
  }

  const text = await postAsr("https://vop.baidu.com/server_api", body);
  return { text, endpoint: "standard" };
}

async function postAsr(url: string, body: Record<string, unknown>): Promise<string> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const j = (await res.json()) as { err_no?: number; err_msg?: string; result?: string[] };
  if (!res.ok || j.err_no !== 0) {
    throw new Error(j.err_msg ?? `百度语音识别失败 (${j.err_no ?? res.status})`);
  }
  const text = (j.result ?? []).join("").trim();
  if (!text) throw new Error("未识别到有效语音，请靠近话筒重试");
  return text;
}
