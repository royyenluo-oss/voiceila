#!/usr/bin/env node
/**
 * 回归：超管会话 HMAC 签名校验（Web Crypto，与 lib/auth/admin-session-token.ts 算法一致）
 */
const VERSION = "v1";
const enc = new TextEncoder();

function sessionSecret() {
  return (
    process.env.VOICEILA_SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    "voiceila-dev-insecure-change-me"
  );
}

function base64UrlEncode(bytes) {
  let bin = "";
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return Buffer.from(bin, "binary").toString("base64url");
}

async function hmacSha256Base64Url(secret, message) {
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

function timingSafeEqualStr(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function createToken(phone, maxAgeSec, secret) {
  const exp = Math.floor(Date.now() / 1000) + maxAgeSec;
  const payload = `${VERSION}|${phone}|${exp}`;
  const sig = await hmacSha256Base64Url(secret, payload);
  return `${payload}|${sig}`;
}

async function parseToken(token, secret) {
  const parts = token.split("|");
  if (parts.length !== 4 || parts[0] !== VERSION) return null;
  const phone = parts[1] ?? "";
  const exp = Number(parts[2]);
  const sig = parts[3] ?? "";
  if (!phone || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const payload = `${parts[0]}|${phone}|${parts[2]}`;
  const expected = await hmacSha256Base64Url(secret, payload);
  if (!timingSafeEqualStr(sig, expected)) return null;
  return { phone };
}

async function main() {
  const secret = sessionSecret();
  const phone = "13800138000";
  const token = await createToken(phone, 3600, secret);
  const ok = await parseToken(token, secret);
  if (!ok || ok.phone !== phone) {
    console.error("[FAIL] admin session token roundtrip");
    process.exit(1);
  }
  const bad = await parseToken(token.replace(/.$/, "x"), secret);
  if (bad) {
    console.error("[FAIL] tampered token should be rejected");
    process.exit(1);
  }
  console.log("[OK] admin session token (Web Crypto HMAC)");
}

main().catch((e) => {
  console.error("[FAIL]", e);
  process.exit(1);
});
