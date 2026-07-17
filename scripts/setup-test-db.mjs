#!/usr/bin/env node
/**
 * 初始化测试库：init.sql（若空）+ 增量迁移 + 种子数据
 * 用法: node scripts/setup-test-db.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadEnvTest() {
  const envPath = path.join(ROOT, ".env.test");
  if (!fs.existsSync(envPath)) {
    console.error("[setup-test-db] 缺少 .env.test");
    process.exit(1);
  }
  const env = {};
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx <= 0) continue;
    const key = trimmed.slice(0, idx).trim();
    let val = trimmed.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

function findPsql() {
  for (const c of [process.env.PSQL_PATH, "/usr/bin/psql", "/usr/local/bin/psql"].filter(Boolean)) {
    if (fs.existsSync(c)) return c;
  }
  const which = spawnSync("which", ["psql"], { encoding: "utf8" });
  if (which.status === 0) return which.stdout.trim().split("\n")[0];
  console.error("[setup-test-db] 未找到 psql");
  process.exit(1);
}

function main() {
  const env = loadEnvTest();
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error("[setup-test-db] .env.test 缺少 DATABASE_URL");
    process.exit(1);
  }

  const psql = findPsql();
  const hasStores = spawnSync(psql, [databaseUrl, "-t", "-A", "-c", "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='stores' LIMIT 1;"], {
    encoding: "utf8",
  });
  if ((hasStores.stdout ?? "").trim() !== "1") {
    console.log("[setup-test-db] 执行 voiceila-init.sql …");
    const init = spawnSync(psql, [databaseUrl, "-v", "ON_ERROR_STOP=1", "-f", path.join(ROOT, "postgres/voiceila-init.sql")], {
      stdio: "inherit",
      cwd: ROOT,
    });
    if (init.status !== 0) process.exit(init.status ?? 1);
  }

  const envLocalPath = path.join(ROOT, ".env.local");
  const backup = fs.existsSync(envLocalPath) ? fs.readFileSync(envLocalPath, "utf8") : null;
  const dbLine = `DATABASE_URL=${databaseUrl}`;
  if (backup) {
    const patched = backup.includes("DATABASE_URL=")
      ? backup.replace(/^DATABASE_URL=.*$/m, dbLine)
      : `${backup}\n${dbLine}\n`;
    fs.writeFileSync(envLocalPath, patched);
  } else {
    fs.writeFileSync(envLocalPath, `${dbLine}\n`);
  }

  console.log("[setup-test-db] 执行增量迁移 …");
  const mig = spawnSync("node", ["scripts/migrate.mjs"], { stdio: "inherit", cwd: ROOT });
  if (backup) fs.writeFileSync(envLocalPath, backup);

  if (mig.status !== 0) process.exit(mig.status ?? 1);

  console.log("[setup-test-db] 写入种子数据 …");
  const seed = spawnSync("node", ["scripts/seed-test-data.mjs"], {
    stdio: "inherit",
    cwd: ROOT,
    env: { ...process.env, ...env, APP_DATA_ENV: "test" },
  });
  process.exit(seed.status ?? 0);
}

main();
