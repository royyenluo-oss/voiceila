import crypto from "node:crypto";

function normalizePem(body: string, label: "PRIVATE" | "PUBLIC"): string {
  const trimmed = body.replace(/\\n/g, "\n").trim();
  if (trimmed.includes("BEGIN")) return trimmed;
  const wrapped = trimmed.replace(/\s+/g, "");
  const lines = wrapped.match(/.{1,64}/g) ?? [wrapped];
  const tag = label === "PRIVATE" ? "RSA PRIVATE KEY" : "PUBLIC KEY";
  return `-----BEGIN ${tag}-----\n${lines.join("\n")}\n-----END ${tag}-----`;
}

export function formatPrivateKey(key: string): string {
  return normalizePem(key, "PRIVATE");
}

export function formatPublicKey(key: string): string {
  return normalizePem(key, "PUBLIC");
}

/** 支付宝 OpenAPI 待签名字符串 */
export function buildSignContent(params: Record<string, string>): string {
  return Object.keys(params)
    .filter((k) => k !== "sign" && params[k] !== undefined && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
}

export function signRSA2(content: string, privateKey: string): string {
  const sign = crypto.createSign("RSA-SHA256");
  sign.update(content, "utf8");
  sign.end();
  return sign.sign(formatPrivateKey(privateKey), "base64");
}

export function verifyRSA2(content: string, signature: string, publicKey: string): boolean {
  try {
    const verify = crypto.createVerify("RSA-SHA256");
    verify.update(content, "utf8");
    verify.end();
    return verify.verify(formatPublicKey(publicKey), signature, "base64");
  } catch {
    return false;
  }
}

export function formatAlipayTimestamp(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function yuanToAlipayAmount(yuan: number): string {
  return (Math.round(yuan * 100) / 100).toFixed(2);
}
