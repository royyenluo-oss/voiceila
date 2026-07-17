import crypto from "node:crypto";

const IAT_HOST = "iat-api.xfyun.cn";
const IAT_PATH = "/v2/iat";

export type XfyunIatBusiness = {
  language?: string;
  accent?: string;
  domain?: string;
  vad_eos?: number;
  dwa?: string;
};

export function buildXfyunIatWsUrl(apiKey: string, apiSecret: string): string {
  const date = new Date().toUTCString();
  const signatureOrigin = `host: ${IAT_HOST}\ndate: ${date}\nGET ${IAT_PATH} HTTP/1.1`;
  const signature = crypto.createHmac("sha256", apiSecret).update(signatureOrigin).digest("base64");
  const authorizationOrigin = `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
  const authorization = Buffer.from(authorizationOrigin).toString("base64");
  return `wss://${IAT_HOST}${IAT_PATH}?authorization=${encodeURIComponent(authorization)}&date=${encodeURIComponent(date)}&host=${IAT_HOST}`;
}

type XfyunWsWord = { cw?: Array<{ w?: string }> };
type XfyunWsResult = {
  sn?: number;
  ls?: boolean;
  pgs?: "apd" | "rpl";
  rg?: number[];
  ws?: XfyunWsWord[];
};

export function extractXfyunSegmentText(result?: XfyunWsResult): string {
  if (!result?.ws?.length) return "";
  return result.ws.map((w) => (w.cw ?? []).map((c) => c.w ?? "").join("")).join("");
}

/** 拼接讯飞听写增量结果（支持 pgs=apd/rpl） */
export class XfyunIatTextAccumulator {
  private segments = new Map<number, string>();

  push(result?: XfyunWsResult): string {
    if (!result) return this.text();
    const sn = result.sn ?? 1;
    const piece = extractXfyunSegmentText(result);
    if (!piece) return this.text();

    if (result.pgs === "rpl" && result.rg?.length === 2) {
      const [from, to] = result.rg;
      for (let i = from; i <= to; i++) this.segments.delete(i);
    }
    this.segments.set(sn, piece);
    return this.text();
  }

  text(): string {
    return [...this.segments.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, v]) => v)
      .join("");
  }

  reset() {
    this.segments.clear();
  }
}

export function defaultXfyunIatBusiness(opts?: XfyunIatBusiness) {
  return {
    language: opts?.language ?? "zh_cn",
    domain: opts?.domain ?? "iat",
    accent: opts?.accent ?? "mandarin",
    vad_eos: opts?.vad_eos ?? 3000,
    dwa: opts?.dwa ?? "wpgs",
  };
}
