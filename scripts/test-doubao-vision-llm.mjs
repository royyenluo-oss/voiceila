#!/usr/bin/env node
/**
 * 验证豆包 Vision LLM（火山方舟）
 * DOUBAO_API_KEY=xxx node scripts/test-doubao-vision-llm.mjs [modelId|ep-xxx]
 */
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const DEFAULT_MODEL = "doubao-1-5-vision-pro-32k-250115";

function resolveDoubaoInvokeModel(modelName, extra) {
  const endpoint = String(extra?.endpoint_id ?? "").trim();
  if (endpoint) return endpoint;
  return (modelName || "").trim() || DEFAULT_MODEL;
}

function loadEnvLocal() {
  const p = path.join(root, ".env.local");
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function main() {
  loadEnvLocal();
  const arg = process.argv[2]?.trim();
  let apiKey = process.env.DOUBAO_API_KEY?.trim() || process.env.ARK_API_KEY?.trim() || "";
  let model = arg || "doubao-1-5-vision-pro-32k-250115";
  let extra = {};

  if (arg?.startsWith("ep-")) {
    extra.endpoint_id = arg;
    model = resolveDoubaoInvokeModel("", extra);
  }

  if (!apiKey && process.env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const r = await pool.query(
      `SELECT api_key, model_name, extra_config FROM ai_provider WHERE template_key='doubao_vision_llm' AND api_key <> '' LIMIT 1`,
    );
    await pool.end();
    const row = r.rows[0];
    if (row) {
      apiKey = row.api_key?.trim() || apiKey;
      if (!arg) {
        extra = row.extra_config ?? {};
        model = resolveDoubaoInvokeModel(row.model_name ?? "", extra);
      }
    }
  }

  if (!apiKey) {
    console.error("请设置 DOUBAO_API_KEY / ARK_API_KEY 或在 AI 设置中填入火山方舟 API Key");
    process.exit(1);
  }

  const res = await fetch("https://ark.cn-beijing.volces.com/api/v3/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: "你是进销存助手，请简短回答。" },
        { role: "user", content: "用一句话介绍你自己。" },
      ],
      temperature: 0.1,
    }),
    signal: AbortSignal.timeout(90_000),
  });

  const raw = await res.text();
  console.log("model:", model, "status:", res.status);
  if (!res.ok) {
    console.error(raw.slice(0, 800));
    process.exit(1);
  }
  const data = JSON.parse(raw);
  console.log("\n--- 回复 ---\n");
  console.log(data.choices?.[0]?.message?.content ?? raw);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
