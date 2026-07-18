#!/usr/bin/env node
/**
 * 发布后冒烟测试：Paddle OCR、Next 站点、可选吊牌图 OCR
 * 用法: node scripts/smoke-test.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const OCR_URL = process.env.PADDLE_OCR_BASE_URL ?? "http://127.0.0.1:8000";
const WEB_URL = process.env.SMOKE_WEB_URL ?? "http://127.0.0.1:3000";
const TAG_IMAGE = path.join(ROOT, process.env.SMOKE_TAG_IMAGE ?? "123456.jpg");

function log(ok, msg) {
  console.log(`${ok ? "✓" : "✗"} ${msg}`);
}

async function waitFor(url, label, tries = 30, intervalMs = 2000) {
  for (let i = 1; i <= tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (r.ok) {
        log(true, `${label} 就绪 (${url})`);
        return true;
      }
    } catch {
      /* retry */
    }
    if (i < tries) await new Promise((r) => setTimeout(r, intervalMs));
  }
  log(false, `${label} 未就绪 (${url})，已等待 ${(tries * intervalMs) / 1000}s`);
  return false;
}

async function testOcrHealth() {
  const url = `${OCR_URL.replace(/\/$/, "")}/health`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) {
      log(false, `Paddle OCR health HTTP ${r.status}`);
      return false;
    }
    log(true, `Paddle OCR health OK`);
    return true;
  } catch (e) {
    log(false, `Paddle OCR 不可达: ${e instanceof Error ? e.message : e}`);
    return false;
  }
}

async function testOcrImage() {
  if (!fs.existsSync(TAG_IMAGE)) {
    log(false, `测试图片不存在: ${TAG_IMAGE}（跳过 OCR 识别测试）`);
    return null;
  }
  const url = `${OCR_URL.replace(/\/$/, "")}/api/ocr`;
  const buf = fs.readFileSync(TAG_IMAGE);
  const body = new FormData();
  body.append("file", new Blob([buf], { type: "image/jpeg" }), "tag.jpg");
  try {
    const r = await fetch(url, { method: "POST", body, signal: AbortSignal.timeout(120_000) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      log(false, `吊牌 OCR 失败 HTTP ${r.status}: ${j.detail ?? j.error ?? ""}`);
      return false;
    }
    const text = String(j.text ?? j.data?.text ?? "").trim();
    log(true, `吊牌 OCR 成功，识别字数 ${text.length}${text ? `，片段: ${text.slice(0, 40)}…` : ""}`);
    return true;
  } catch (e) {
    log(false, `吊牌 OCR 请求失败: ${e instanceof Error ? e.message : e}`);
    return false;
  }
}

async function testWebLogin() {
  try {
    const r = await fetch(`${WEB_URL}/login`, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) {
      log(false, `进销存站点 /login HTTP ${r.status}`);
      return false;
    }
    const html = await r.text();
    if (!/Voiceila|登录|验证码/.test(html)) {
      log(false, "进销存 /login 页面内容异常");
      return false;
    }
    log(true, `进销存站点 /login 正常`);
    return true;
  } catch (e) {
    log(false, `进销存站点不可达: ${e instanceof Error ? e.message : e}`);
    return false;
  }
}

function verifyProductionConfig() {
  if (process.env.NODE_ENV !== "production") return;
  const issues = [];
  if (!process.env.VOICEILA_SESSION_SECRET?.trim()) {
    issues.push("VOICEILA_SESSION_SECRET");
  }
  if (process.env.NEXT_PUBLIC_ENABLE_MAGIC_LOGIN === "1") {
    issues.push("NEXT_PUBLIC_ENABLE_MAGIC_LOGIN=1");
  }
  if (process.env.VOICEILA_ALLOW_DEV_LOGIN === "1") {
    issues.push("VOICEILA_ALLOW_DEV_LOGIN=1");
  }
  if (process.env.VOICEILA_SMS_DEBUG === "1") {
    issues.push("VOICEILA_SMS_DEBUG=1");
  }
  if (issues.length > 0) {
    console.error(`[smoke] 生产安全配置未通过（${issues.length} 项）: ${issues.join("；")}`);
    process.exit(1);
  }
  log(true, "生产安全配置检查通过");
}

async function main() {
  console.log("[smoke] 开始冒烟测试…");
  console.log(`[smoke] OCR: ${OCR_URL}  WEB: ${WEB_URL}`);
  verifyProductionConfig();

  await waitFor(`${OCR_URL.replace(/\/$/, "")}/health`, "Paddle OCR");
  await waitFor(`${WEB_URL}/login`, "进销存 Web");

  const results = [];
  results.push(await testOcrHealth());
  results.push(await testWebLogin());
  const ocrImg = await testOcrImage();
  if (ocrImg !== null) results.push(ocrImg);

  const failed = results.filter((x) => x === false).length;
  if (failed > 0) {
    console.error(`[smoke] 失败 ${failed} 项，请检查上方日志`);
    process.exit(1);
  }
  console.log("[smoke] 全部通过，系统可用。");
}

main();
