#!/usr/bin/env node
/**
 * 清理 30 天前的 platform_audit_logs / platform_api_usage_logs
 * 建议 cron: 0 3 * * * cd /path/to/voiceila && node scripts/cleanup-platform-logs.mjs
 */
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

async function main() {
  loadEnvLocal();
  const url = process.env.DATABASE_URL?.trim() || process.env.DATABASE_ADMIN_URL?.trim();
  if (!url) {
    console.error("[cleanup-platform-logs] 缺少 DATABASE_URL");
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString: url });
  try {
    const audit = await pool.query(
      `WITH d AS (
         DELETE FROM platform_audit_logs WHERE created_at < now() - interval '30 days'
         RETURNING 1
       ) SELECT COUNT(*)::text AS count FROM d`
    );
    const api = await pool.query(
      `WITH d AS (
         DELETE FROM platform_api_usage_logs WHERE created_at < now() - interval '30 days'
         RETURNING 1
       ) SELECT COUNT(*)::text AS count FROM d`
    );
    console.log(
      `[cleanup-platform-logs] audit=${audit.rows[0]?.count ?? 0}, api_usage=${api.rows[0]?.count ?? 0}`
    );
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error("[cleanup-platform-logs]", e);
  process.exit(1);
});
