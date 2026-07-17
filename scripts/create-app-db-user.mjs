#!/usr/bin/env node
/**
 * 创建/重置 voiceila_app 数据库用户并输出应用连接串
 *
 * 用法（需 postgres 超级用户）:
 *   DATABASE_ADMIN_URL=postgresql://postgres:***@127.0.0.1:5432/voiceila node scripts/create-app-db-user.mjs
 *
 * 或在本机 .env.local 中 DATABASE_URL 为 postgres 时直接:
 *   node scripts/create-app-db-user.mjs
 */
import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadEnvLocal() {
  const p = path.join(ROOT, ".env.local");
  if (!fs.existsSync(p)) return;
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
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

function adminUrl() {
  return (
    process.env.DATABASE_ADMIN_URL?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    ""
  );
}

async function main() {
  loadEnvLocal();
  const url = adminUrl();
  if (!url) {
    console.error("[create-app-db-user] 请设置 DATABASE_ADMIN_URL 或 DATABASE_URL（postgres 用户）");
    process.exit(1);
  }

  const migrate = spawnSync("node", ["scripts/migrate.mjs"], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: url },
  });
  if (migrate.status !== 0) {
    process.exit(migrate.status ?? 1);
  }

  const password = randomBytes(18).toString("base64url");
  const pool = new pg.Pool({ connectionString: url });
  const dbName = new URL(url.replace(/^postgresql:/, "http:")).pathname.replace(/^\//, "") || "voiceila";
  try {
    const roleCheck = await pool.query(`SELECT 1 FROM pg_roles WHERE rolname = 'voiceila_app'`);
    if (!roleCheck.rows[0]) {
      await pool.query(`CREATE ROLE voiceila_app LOGIN PASSWORD $1`, [password]);
      const r = spawnSync(
        "psql",
        [url, "-v", "ON_ERROR_STOP=1", "-f", path.join(ROOT, "postgres/app-db-role-migration.sql")],
        { stdio: "inherit" }
      );
      if (r.status !== 0) process.exit(r.status ?? 1);
    } else {
      await pool.query(`ALTER ROLE voiceila_app WITH LOGIN PASSWORD $1`, [password]);
    }
    const safeDb = dbName.replace(/"/g, '""');
    await pool.query(`GRANT CONNECT ON DATABASE "${safeDb}" TO voiceila_app`);
  } finally {
    await pool.end();
  }

  const parsed = new URL(url.replace(/^postgresql:/, "http:"));
  parsed.username = "voiceila_app";
  parsed.password = password;
  const appUrl = `postgresql://${parsed.username}:${encodeURIComponent(parsed.password)}@${parsed.host}${parsed.pathname}`;

  console.log("\n[create-app-db-user] 已创建/更新 voiceila_app");
  console.log("将以下行写入 .env.local（应用进程使用，迁移仍用 postgres）：\n");
  console.log(`DATABASE_URL=${appUrl}`);
  console.log("\n迁移命令示例:");
  console.log(`DATABASE_URL=${url} node scripts/migrate.mjs`);
}

main().catch((e) => {
  console.error("[create-app-db-user]", e);
  process.exit(1);
});
