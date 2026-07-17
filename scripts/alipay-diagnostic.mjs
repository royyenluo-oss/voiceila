import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadEnv() {
  try {
    const raw = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
    for (const line of raw.split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i <= 0) continue;
      const k = t.slice(0, i);
      let v = t.slice(i + 1);
      if (!process.env[k]) process.env[k] = v;
    }
  } catch {
    /* ignore */
  }
}

function formatPrivateKey(key) {
  const trimmed = key.replace(/\\n/g, "\n").trim();
  if (trimmed.includes("BEGIN")) return trimmed;
  const wrapped = trimmed.replace(/\s+/g, "");
  const lines = wrapped.match(/.{1,64}/g) ?? [wrapped];
  return `-----BEGIN RSA PRIVATE KEY-----\n${lines.join("\n")}\n-----END RSA PRIVATE KEY-----`;
}

function formatPublicKey(key) {
  const trimmed = key.replace(/\\n/g, "\n").trim();
  if (trimmed.includes("BEGIN")) return trimmed;
  const wrapped = trimmed.replace(/\s+/g, "");
  const lines = wrapped.match(/.{1,64}/g) ?? [wrapped];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join("\n")}\n-----END PUBLIC KEY-----`;
}

function buildSignContent(params) {
  return Object.keys(params)
    .filter((k) => k !== "sign" && params[k] !== undefined && params[k] !== "")
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
}

function signRSA2(content, privateKey) {
  const sign = crypto.createSign("RSA-SHA256");
  sign.update(content, "utf8");
  sign.end();
  return sign.sign(formatPrivateKey(privateKey), "base64");
}

function formatTimestamp(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

loadEnv();

const sandbox = process.env.ALIPAY_SANDBOX === "1" || process.env.ALIPAY_SANDBOX === "true";
const gateway =
  process.env.ALIPAY_GATEWAY_URL?.trim() ||
  (sandbox ? "https://openapi-sandbox.dl.alipaydev.com/gateway.do" : "https://openapi.alipay.com/gateway.do");
const appId = process.env.ALIPAY_APP_ID?.trim() || "";
const privateKey = process.env.ALIPAY_PRIVATE_KEY?.trim() || "";
const publicKey = process.env.ALIPAY_PUBLIC_KEY?.trim() || "";
const base = (process.env.ALIPAY_PUBLIC_BASE_URL || "https://www.zhihongxuan.com").replace(/\/$/, "");

console.log("=== Alipay Diagnostic ===");
console.log({ appId, sandbox, gateway, notifyUrl: `${base}/api/payment/alipay/notify` });

try {
  const sig = crypto.createSign("RSA-SHA256").update("test").sign(formatPrivateKey(privateKey), "base64");
  console.log("private key: OK", sig.slice(0, 24) + "...");
} catch (e) {
  console.error("private key: FAIL", e.message);
  process.exit(1);
}

const outTradeNo = ("VD" + Date.now()).slice(0, 32);
const biz = JSON.stringify({
  out_trade_no: outTradeNo,
  product_code: "FAST_INSTANT_TRADE_PAY",
  total_amount: "0.01",
  subject: "Voiceila调试",
});
const params = {
  app_id: appId,
  method: "alipay.trade.page.pay",
  format: "JSON",
  charset: "utf-8",
  sign_type: "RSA2",
  timestamp: formatTimestamp(),
  version: "1.0",
  notify_url: `${base}/api/payment/alipay/notify`,
  return_url: `${base}/payment/alipay/return`,
  biz_content: biz,
};
params.sign = signRSA2(buildSignContent(params), privateKey);

const action = `${gateway}?charset=utf-8`;
const formHtml = `<form action="${action}" method="POST"><input name="app_id" value="${appId}"/></form>`;
console.log("page pay form (local): OK", formHtml.includes("gateway.do"));

const qBiz = JSON.stringify({ out_trade_no: "NONEXIST" + Date.now() });
const qParams = {
  app_id: appId,
  method: "alipay.trade.query",
  format: "JSON",
  charset: "utf-8",
  sign_type: "RSA2",
  timestamp: formatTimestamp(),
  version: "1.0",
  biz_content: qBiz,
};
qParams.sign = signRSA2(buildSignContent(qParams), privateKey);
const qRes = await fetch(gateway, {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
  body: new URLSearchParams(qParams).toString(),
});
const qText = await qRes.text();
const qJson = JSON.parse(qText);
const qNode = qJson.alipay_trade_query_response || qJson.error_response;
console.log(
  "trade.query:",
  qNode?.code,
  qNode?.sub_code || qNode?.sub_msg || qNode?.msg,
  qNode?.code === "40004" ? "(签名/APPID 正常)" : ""
);
