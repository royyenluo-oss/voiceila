import { createHash, createHmac } from "crypto";

function sha256Hex(data: string) {
  return createHash("sha256").update(data, "utf8").digest("hex");
}

function hmacSha256(key: Buffer | string, data: string) {
  return createHmac("sha256", key).update(data, "utf8").digest();
}

export async function callTencentOcrApi(params: {
  secretId: string;
  secretKey: string;
  action?: string;
  version?: string;
  region?: string;
  body: Record<string, unknown>;
  timeoutMs?: number;
}) {
  const secretId = params.secretId.trim();
  const secretKey = params.secretKey.trim();
  if (!secretId || !secretKey) throw new Error("请配置腾讯云 SecretId 与 SecretKey");

  const service = "ocr";
  const host = "ocr.tencentcloudapi.com";
  const endpoint = `https://${host}`;
  const action = params.action ?? "GeneralAccurateOCR";
  const version = params.version ?? "2018-11-19";
  const region = params.region ?? "ap-guangzhou";
  const timestamp = Math.floor(Date.now() / 1000);
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);

  const payload = JSON.stringify(params.body);
  const hashedPayload = sha256Hex(payload);
  const canonicalHeaders =
    "content-type:application/json; charset=utf-8\n" + `host:${host}\n` + `x-tc-action:${action.toLowerCase()}\n`;
  const signedHeaders = "content-type;host;x-tc-action";
  const canonicalRequest = ["POST", "/", "", canonicalHeaders, signedHeaders, hashedPayload].join("\n");

  const credentialScope = `${date}/${service}/tc3_request`;
  const stringToSign = ["TC3-HMAC-SHA256", String(timestamp), credentialScope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmacSha256(`TC3${secretKey}`, date);
  const kService = hmacSha256(kDate, service);
  const kSigning = hmacSha256(kService, "tc3_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign, "utf8").digest("hex");

  const authorization = `TC3-HMAC-SHA256 Credential=${secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      Host: host,
      "X-TC-Action": action,
      "X-TC-Version": version,
      "X-TC-Timestamp": String(timestamp),
      "X-TC-Region": region,
      Authorization: authorization,
    },
    body: payload,
    signal: AbortSignal.timeout(params.timeoutMs ?? 60_000),
  });

  const raw = await res.text();
  if (!res.ok) throw new Error(`腾讯云 OCR 失败 ${res.status}：${raw.slice(0, 300)}`);
  const j = JSON.parse(raw) as {
    Response?: {
      Error?: { Message?: string; Code?: string };
      TextDetections?: { DetectedText: string }[];
    };
  };
  if (j.Response?.Error) {
    throw new Error(j.Response.Error.Message ?? j.Response.Error.Code ?? "腾讯云 OCR 错误");
  }
  return j.Response ?? {};
}
