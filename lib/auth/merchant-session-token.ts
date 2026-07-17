import { getSessionSecret } from "@/lib/auth/session-secret";

const VERSION = "v1";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc = new TextEncoder();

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

/** HMAC 签名商户会话（userId + 过期时间），Edge/Node 通用 Web Crypto */
export async function createMerchantSessionToken(userId: string, maxAgeSec: number): Promise<string> {
  if (!UUID.test(userId)) throw new Error("Invalid user id");
  const exp = Math.floor(Date.now() / 1000) + maxAgeSec;
  const payload = `${VERSION}|${userId}|${exp}`;
  const sig = await hmacSha256Base64Url(getSessionSecret(), payload);
  return `${payload}|${sig}`;
}

export async function parseMerchantSessionToken(token: string): Promise<{ userId: string } | null> {
  const trimmed = token.trim();
  if (!trimmed || UUID.test(trimmed)) return null;

  const parts = trimmed.split("|");
  if (parts.length !== 4 || parts[0] !== VERSION) return null;
  const userId = parts[1] ?? "";
  const exp = Number(parts[2]);
  const sig = parts[3] ?? "";
  if (!UUID.test(userId) || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;

  const payload = `${parts[0]}|${userId}|${parts[2]}`;
  const expected = await hmacSha256Base64Url(getSessionSecret(), payload);
  if (!timingSafeEqualStr(sig, expected)) return null;
  return { userId };
}
