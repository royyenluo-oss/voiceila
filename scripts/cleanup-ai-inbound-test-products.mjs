#!/usr/bin/env node
/** 清理测试产生的重复 AI 编号库存（bill.jpg 小兔系列） */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadEnv() {
  for (const f of [".env.local", ".env"]) {
    const p = path.join(ROOT, f);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

async function main() {
  loadEnv();
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const ids = await client.query(
      `SELECT id FROM inventory_items WHERE product_code LIKE 'AI%' OR style LIKE '%小兔%'`
    );
    const idList = ids.rows.map((r) => r.id);
    if (idList.length === 0) {
      console.log("无待清理的 AI/小兔 测试库存");
      await client.query("ROLLBACK");
      return;
    }
    await client.query(`DELETE FROM inventory_batches WHERE inventory_item_id = ANY($1::uuid[])`, [idList]);
    await client.query(`DELETE FROM inbound_items WHERE product_code LIKE 'AI%' OR style LIKE '%小兔%'`);
    const del = await client.query(`DELETE FROM inventory_items WHERE id = ANY($1::uuid[])`, [idList]);
    await client.query("COMMIT");
    console.log(`已清理 inventory_items ${del.rowCount} 条及相关批次/入库记录`);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
