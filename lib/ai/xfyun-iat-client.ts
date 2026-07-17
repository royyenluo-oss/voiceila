import {
  XfyunIatTextAccumulator,
  buildXfyunIatWsUrl,
  defaultXfyunIatBusiness,
} from "./xfyun-iat";

const CHUNK_BYTES = 1280;

function int16ToBase64(buf: Buffer): string {
  return buf.toString("base64");
}

type XfyunWsPayload = {
  code?: number;
  message?: string;
  data?: {
    status?: number;
    result?: Parameters<XfyunIatTextAccumulator["push"]>[0];
  };
};

/** 服务端一次性听写（录后识别，讯飞 batch 模式） */
export async function invokeXfyunIatFromPcm(opts: {
  apiKey: string;
  apiSecret: string;
  appId: string;
  audio: Buffer;
  language?: string;
  accent?: string;
}): Promise<string> {
  if (!opts.audio.length) throw new Error("录音为空，请靠近话筒说话");
  if (!opts.appId.trim()) throw new Error("未配置讯飞 APPID");

  const wsUrl = buildXfyunIatWsUrl(opts.apiKey, opts.apiSecret);
  const acc = new XfyunIatTextAccumulator();

  return new Promise<string>((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      reject(new Error("讯飞听写超时"));
    }, 25_000);

    const fail = (msg: string) => {
      clearTimeout(timer);
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      reject(new Error(msg));
    };

    ws.onerror = () => fail("讯飞听写连接失败");
    ws.onmessage = (ev) => {
      try {
        const payload = JSON.parse(String(ev.data)) as XfyunWsPayload;
        if (payload.code !== 0) {
          fail(payload.message ?? `讯飞听写失败 (${payload.code})`);
          return;
        }
        if (payload.data?.result) acc.push(payload.data.result);
        if (payload.data?.status === 2) {
          clearTimeout(timer);
          ws.close();
          const text = acc.text().trim();
          if (!text) fail("未识别到有效语音，请靠近话筒重试");
          else resolve(text);
        }
      } catch (e) {
        fail(e instanceof Error ? e.message : "讯飞听写解析失败");
      }
    };

    ws.onopen = () => {
      const business = defaultXfyunIatBusiness({
        language: opts.language,
        accent: opts.accent,
      });
      let offset = 0;
      while (offset < opts.audio.length) {
        const end = Math.min(offset + CHUNK_BYTES, opts.audio.length);
        const chunk = opts.audio.subarray(offset, end);
        const status = offset === 0 ? 0 : end >= opts.audio.length ? 2 : 1;
        ws.send(
          JSON.stringify({
            common: offset === 0 ? { app_id: opts.appId } : undefined,
            business: offset === 0 ? business : undefined,
            data: {
              status,
              format: "audio/L16;rate=16000",
              encoding: "raw",
              audio: int16ToBase64(chunk),
            },
          })
        );
        offset = end;
      }
      if (opts.audio.length === 0) {
        ws.send(
          JSON.stringify({
            common: { app_id: opts.appId },
            business,
            data: { status: 2, format: "audio/L16;rate=16000", encoding: "raw", audio: "" },
          })
        );
      }
    };
  });
}
