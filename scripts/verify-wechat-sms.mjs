/**
 * 验证微信 openid 绑定与超管短信配置逻辑（不依赖真实微信/腾讯云）
 * 用法: node scripts/verify-wechat-sms.mjs
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadDatabaseUrl() {
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) throw new Error("缺少 .env.local");
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    if (line.startsWith("DATABASE_URL=")) {
      let v = line.slice("DATABASE_URL=".length).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      return v;
    }
  }
  throw new Error("DATABASE_URL 未配置");
}

const pool = new pg.Pool({ connectionString: loadDatabaseUrl() });

async function main() {
  const checks = [];

  const cols = await pool.query(`
    SELECT table_name, column_name FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'merchants' AND column_name = 'wechat_openid') OR
        (table_name = 'wechat_users' AND column_name = 'openid') OR
        (table_name = 'system_config' AND column_name IN ('sms_secret_id','sms_secret_key','sms_template_id','sms_sign_name','is_sms_enabled'))
      )
    ORDER BY table_name, column_name`);
  checks.push(["schema columns", cols.rowCount >= 7, cols.rows.map((r) => `${r.table_name}.${r.column_name}`).join(", ")]);

  const idx = await pool.query(`
    SELECT indexname FROM pg_indexes
    WHERE schemaname = 'public' AND indexname IN ('idx_merchants_wechat_openid', 'idx_wechat_users_openid')`);
  checks.push(["unique indexes", idx.rowCount === 2, idx.rows.map((r) => r.indexname).join(", ")]);

  const sys = await pool.query(`SELECT is_sms_enabled FROM system_config WHERE id = 1`);
  checks.push(["system_config row", sys.rowCount === 1, `is_sms_enabled=${sys.rows[0]?.is_sms_enabled}`]);

  const testOpenid = `test_openid_${Date.now()}`;
  const userId1 = crypto.randomUUID();
  const userId2 = crypto.randomUUID();

  await pool.query(
    `INSERT INTO wechat_users (user_id, openid, nickname, login_type, last_login_at)
     VALUES ($1::uuid, $2, '测试', 'wechat_scan', now())`,
    [userId1, testOpenid]
  );

  const again = await pool.query(`SELECT user_id FROM wechat_users WHERE openid = $1`, [testOpenid]);
  checks.push(["wechat_users openid lookup", again.rows[0]?.user_id === userId1, again.rows[0]?.user_id]);

  await pool.query(
    `INSERT INTO merchants (owner_user_id, shop_name, contact_name, contact_phone, address, wechat_openid)
     VALUES ($1::uuid, '测试店', '张三', '13900001111', '上海 上海市 浦东新区 测试路1号', $2)`,
    [userId2, testOpenid]
  );

  const merchant = await pool.query(
    `SELECT owner_user_id FROM merchants WHERE wechat_openid = $1`,
    [testOpenid]
  );
  checks.push(["merchant wechat_openid bind", merchant.rows[0]?.owner_user_id === userId2, merchant.rows[0]?.owner_user_id]);

  await pool.query(`DELETE FROM merchants WHERE wechat_openid = $1`, [testOpenid]);
  await pool.query(`DELETE FROM wechat_users WHERE openid = $1`, [testOpenid]);

  let failed = 0;
  for (const [name, ok, detail] of checks) {
    const mark = ok ? "PASS" : "FAIL";
    console.log(`[${mark}] ${name}: ${detail}`);
    if (!ok) failed++;
  }

  await pool.end();
  if (failed) {
    console.error(`\n${failed} 项验证失败`);
    process.exit(1);
  }
  console.log("\n全部验证通过");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
