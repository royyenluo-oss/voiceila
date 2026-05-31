/**
 * 清空店铺/商户业务数据，保留平台配置（system_config、ai_provider 全局、platform_admins 等）
 * Usage: node scripts/clear-store-data.mjs
 */
import pg from "pg";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";

function loadEnvLocal() {
  const p = resolve(process.cwd(), ".env.local");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 1) continue;
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnvLocal();

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const TABLES_ORDER = [
  "sales_order_items",
  "sales_orders",
  "sales_drafts",
  "member_activity_logs",
  "member_transactions",
  "member_tag_assignments",
  "member_coupons",
  "member_tags",
  "members",
  "coupons",
  "stock_take_lines",
  "stock_take_orders",
  "stock_adjustments",
  "inventory_batches",
  "inbound_items",
  "import_logs",
  "inventory_items",
  "product_color_options",
  "product_size_options",
  "product_types",
  "inbound_field_dict",
  "inbound_tasks",
  "stocktake_records",
  "stocktake_tasks",
  "store_invite_codes",
  "store_settings",
  "merchant_user_roles",
  "merchant_roles",
  "product_images",
  "stores",
  "merchants",
  "business_profiles",
  "wechat_users",
  "phone_accounts",
  "merchant_sessions",
];

async function tableExists(name) {
  const r = await pool.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1`,
    [name]
  );
  return r.rowCount > 0;
}

console.log("Clearing store/merchant business data…");
for (const t of TABLES_ORDER) {
  if (!(await tableExists(t))) continue;
  try {
    const r = await pool.query(`DELETE FROM public.${t}`);
    console.log(`  ${t}: ${r.rowCount ?? 0} rows`);
  } catch (e) {
    console.warn(`  ${t}: skip (${e.message})`);
  }
}

await pool.end();
console.log("Done. Platform config and super admins preserved.");
