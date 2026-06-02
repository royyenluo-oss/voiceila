#!/usr/bin/env node
/**
 * 自动执行 postgres/*.sql 增量迁移（幂等脚本可重复跑，已执行过的跳过）
 * 用法: node scripts/migrate.mjs
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const POSTGRES_DIR = path.join(ROOT, "postgres");
const MANIFEST_PATH = path.join(POSTGRES_DIR, "migrations.manifest.json");

const IS_WIN = process.platform === "win32";

const PSQL_CANDIDATES = [
  process.env.PSQL_PATH,
  ...(IS_WIN
    ? [
        "C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe",
        "C:\\Program Files\\PostgreSQL\\17\\bin\\psql.exe",
        "C:\\Program Files\\PostgreSQL\\16\\bin\\psql.exe",
        "C:\\Program Files\\PostgreSQL\\15\\bin\\psql.exe",
      ]
    : ["/usr/bin/psql", "/usr/local/bin/psql"]),
].filter(Boolean);

function log(msg) {
  console.log(`[migrate] ${msg}`);
}

function fail(msg, code = 1) {
  console.error(`[migrate] ERROR: ${msg}`);
  process.exit(code);
}

function loadEnvLocal() {
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) fail("未找到 .env.local，请先配置 DATABASE_URL");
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
  for (const c of PSQL_CANDIDATES) {
    if (c && fs.existsSync(c)) return c;
  }
  const finder = IS_WIN ? "where" : "which";
  const which = spawnSync(finder, ["psql"], { shell: IS_WIN, encoding: "utf8" });
  if (which.status === 0) {
    const lines = which.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (const line of lines) {
      if (IS_WIN && !line.toLowerCase().endsWith("psql.exe")) continue;
      if (!IS_WIN || fs.existsSync(line)) return line;
    }
  }
  fail(
    IS_WIN
      ? "未找到 psql.exe，请安装 PostgreSQL 或设置环境变量 PSQL_PATH"
      : "未找到 psql，请安装客户端: sudo apt install -y postgresql-client  或设置 PSQL_PATH=/usr/bin/psql"
  );
}

function psql(psqlExe, databaseUrl, args) {
  const r = spawnSync(psqlExe, [databaseUrl, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return r;
}

function psqlQuery(psqlExe, databaseUrl, sql) {
  const r = psql(psqlExe, databaseUrl, ["-v", "ON_ERROR_STOP=1", "-t", "-A", "-c", sql]);
  if (r.status !== 0) {
    fail(r.stderr?.trim() || r.stdout?.trim() || "psql 查询失败");
  }
  return (r.stdout ?? "").trim();
}

function ensureMigrationTable(psqlExe, databaseUrl) {
  psqlQuery(
    psqlExe,
    databaseUrl,
    `CREATE TABLE IF NOT EXISTS public.schema_migrations (
      filename text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    );`
  );
}

function isApplied(psqlExe, databaseUrl, filename) {
  const escaped = filename.replace(/'/g, "''");
  const out = psqlQuery(
    psqlExe,
    databaseUrl,
    `SELECT 1 FROM public.schema_migrations WHERE filename = '${escaped}' LIMIT 1;`
  );
  return out === "1";
}

function markApplied(psqlExe, databaseUrl, filename) {
  const escaped = filename.replace(/'/g, "''");
  psqlQuery(
    psqlExe,
    databaseUrl,
    `INSERT INTO public.schema_migrations (filename) VALUES ('${escaped}') ON CONFLICT DO NOTHING;`
  );
}

function bootstrapLegacyDb(psqlExe, databaseUrl, files) {
  const count = psqlQuery(psqlExe, databaseUrl, "SELECT COUNT(*)::text FROM public.schema_migrations;");
  if (count !== "0") return;

  const hasMerchants = psqlQuery(
    psqlExe,
    databaseUrl,
    "SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='merchants' LIMIT 1;"
  );
  if (hasMerchants !== "1") return;

  log("检测到已有业务库且无迁移记录，自动标记历史脚本为已执行（避免重复跑）…");
  for (const name of files) {
    markApplied(psqlExe, databaseUrl, name);
    log(`  已标记: ${name}`);
  }
}

function loadManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) fail(`未找到 ${MANIFEST_PATH}`);
  const j = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  if (!Array.isArray(j.migrations) || j.migrations.length === 0) fail("migrations.manifest.json 为空");
  return j.migrations;
}

function main() {
  const env = loadEnvLocal();
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) fail(".env.local 中缺少 DATABASE_URL");

  const psqlExe = findPsql();
  log(`使用 psql: ${psqlExe}`);

  ensureMigrationTable(psqlExe, databaseUrl);

  const files = loadManifest();
  bootstrapLegacyDb(psqlExe, databaseUrl, files);

  let applied = 0;
  let skipped = 0;

  for (const name of files) {
    const filePath = path.join(POSTGRES_DIR, name);
    if (!fs.existsSync(filePath)) fail(`迁移文件不存在: ${filePath}`);

    if (isApplied(psqlExe, databaseUrl, name)) {
      log(`跳过（已执行）: ${name}`);
      skipped++;
      continue;
    }

    log(`执行: ${name} ...`);
    const r = psql(psqlExe, databaseUrl, ["-v", "ON_ERROR_STOP=1", "-f", filePath]);
    const out = [r.stdout, r.stderr].filter(Boolean).join("\n").trim();
    if (out) console.log(out);
    if (r.status !== 0) fail(`${name} 执行失败`);

    markApplied(psqlExe, databaseUrl, name);
    log(`完成: ${name}`);
    applied++;
  }

  log(`全部完成。本次新执行 ${applied} 个，跳过 ${skipped} 个。`);
}

main();
