const VERSION = "v1";
const enc = new TextEncoder();

function sessionSecret(): string {
  const s = process.env.VOICEILA_SESSION_SECRET?.trim() || process.env.DATABASE_URL?.trim();
  if (!s) return "voiceila-dev-insecure-change-me";
  return s;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = "";
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function hmacSha256Base64Url(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return base64UrlEncode(new Uint8Array(sig));
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** HMAC 签名管理员会话（phone + 过期时间），Edge/Node 通用 Web Crypto */
export async function createAdminSessionToken(phone: string, maxAgeSec: number): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + maxAgeSec;
  const payload = `${VERSION}|${phone}|${exp}`;
  const sig = await hmacSha256Base64Url(sessionSecret(), payload);
  return `${payload}|${sig}`;
}

export async function parseAdminSessionToken(token: string): Promise<{ phone: string } | null> {
  const parts = token.split("|");
  if (parts.length !== 4 || parts[0] !== VERSION) return null;
  const phone = parts[1] ?? "";
  const exp = Number(parts[2]);
  const sig = parts[3] ?? "";
  if (!phone || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const payload = `${parts[0]}|${phone}|${parts[2]}`;
  const expected = await hmacSha256Base64Url(sessionSecret(), payload);
  if (!timingSafeEqualStr(sig, expected)) return null;
  return { phone };
}
