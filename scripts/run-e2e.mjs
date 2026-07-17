#!/usr/bin/env node
/**
 * E2E 入口：加载 .env.test，在独立端口启动 dev（避免占用 PM2 的 3000）
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadEnvTest() {
  const p = path.join(ROOT, ".env.test");
  if (!fs.existsSync(p)) {
    console.error("[run-e2e] 缺少 .env.test");
    process.exit(1);
  }
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadEnvTest();

if (!process.env.E2E_PORT) process.env.E2E_PORT = "3001";

const args = process.argv.slice(2);
const r = spawnSync("npx", ["playwright", "test", ...args], {
  cwd: ROOT,
  stdio: "inherit",
  env: process.env,
  shell: false,
});
process.exit(r.status ?? 1);
