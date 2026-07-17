#!/usr/bin/env node
/**
 * 统一调用 k6：优先 K6_BIN → k6.config.local.json → PATH 中的 k6
 *
 * 用法:
 *   node scripts/run-k6.mjs tests/perf/health.js
 *   node scripts/run-k6.mjs tests/perf/health.js -e BASE_URL=http://127.0.0.1:3000
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadLocalConfig() {
  const p = path.join(ROOT, "k6.config.local.json");
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    console.error("[run-k6] 无法解析 k6.config.local.json");
    process.exit(1);
  }
}

function resolveK6Bin() {
  const fromEnv = process.env.K6_BIN?.trim();
  if (fromEnv) return fromEnv;

  const cfg = loadLocalConfig();
  if (cfg?.bin?.trim()) return cfg.bin.trim();
  if (cfg?.home?.trim()) {
    const exe = process.platform === "win32" ? "k6.exe" : "k6";
    return path.join(cfg.home.trim(), exe);
  }

  return "k6";
}

function main() {
  const scriptArgs = process.argv.slice(2);
  if (!scriptArgs.length) {
    console.error("用法: node scripts/run-k6.mjs <k6-script.js> [k6 参数...]");
    process.exit(1);
  }

  const k6Bin = resolveK6Bin();
  const r = spawnSync(k6Bin, ["run", ...scriptArgs], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
    shell: process.platform === "win32",
  });

  if (r.error) {
    console.error(`[run-k6] 无法执行: ${k6Bin}`);
    console.error(r.error.message);
    console.error("请配置 k6.config.local.json 或设置环境变量 K6_BIN");
    process.exit(1);
  }
  process.exit(r.status ?? 1);
}

main();
