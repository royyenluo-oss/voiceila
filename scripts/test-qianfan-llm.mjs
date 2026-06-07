#!/usr/bin/env node
/**
 * 验证百度千帆 LLM 调用
 * QIANFAN_API_KEY=bce-v3/ALTAK-xxx node scripts/test-qianfan-llm.mjs [modelId]
 */
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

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
  const model = process.argv[2]?.trim() || "ernie-4.5-turbo-128k";
  let apiKey = process.env.QIANFAN_API_KEY?.trim() || "";

  if (!apiKey && process.env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    const r = await pool.query(
      `SELECT api_key FROM ai_provider WHERE template_key='qianfan_llm' AND api_key <> '' LIMIT 1`,
    );
    await pool.end();
    apiKey = r.rows[0]?.api_key?.trim() || "";
  }

  if (!apiKey) {
    console.error("请设置 QIANFAN_API_KEY 或在 AI 设置中为百度千帆填入 API Key");
    process.exit(1);
  }

  const res = await fetch("https://qianfan.baidubce.com/v2/chat/completions", {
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
