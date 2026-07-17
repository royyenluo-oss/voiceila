#!/usr/bin/env node
/**
 * 测试库种子数据：双商户 / 双门店 / 库存 SKU / 会员
 * 固定 UUID 便于测试断言
 */
import pg from "pg";

const IDS = {
  userA: "11111111-1111-4111-8111-111111111111",
  userB: "22222222-2222-4222-8222-222222222222",
  merchantA: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  merchantB: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  storeA: "aaaaaaaa-0001-4001-8001-000000000001",
  storeB: "bbbbbbbb-0002-4002-8002-000000000002",
  productTypeA: "aaaaaaaa-0001-4001-8001-000000000011",
  invHighStock: "aaaaaaaa-0001-4001-8001-000000000021",
  invLowStock: "aaaaaaaa-0001-4001-8001-000000000022",
  invStoreB: "bbbbbbbb-0002-4002-8002-000000000021",
  memberA: "aaaaaaaa-0001-4001-8001-000000000031",
  batchHigh: "aaaaaaaa-0001-4001-8001-000000000041",
  batchLow: "aaaaaaaa-0001-4001-8001-000000000042",
};

function databaseUrl() {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.DATABASE_URL_TEST?.trim() ||
    "postgresql://postgres:zhihong0510@127.0.0.1:5432/voiceila_test"
  );
}

async function main() {
  const pool = new pg.Pool({ connectionString: databaseUrl() });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // 清理可重复种子（保留 schema）
    await client.query(`
      TRUNCATE TABLE
        sales_order_items, sales_orders, inventory_batches, inventory_items,
        product_types, members, merchant_user_roles, merchants, stores,
        phone_accounts, wechat_users, business_profiles
      RESTART IDENTITY CASCADE;
    `);

    await client.query(
      `INSERT INTO phone_accounts (id, phone) VALUES ($1::uuid, $2), ($3::uuid, $4)
       ON CONFLICT (phone) DO UPDATE SET id = EXCLUDED.id`,
      [IDS.userA, "13800138000", IDS.userB, "13900139000"]
    );

    await client.query(
      `INSERT INTO wechat_users (user_id, nickname, login_type) VALUES ($1::uuid, 'TestA', 'phone'), ($2::uuid, 'TestB', 'phone')
       ON CONFLICT (user_id) DO NOTHING`,
      [IDS.userA, IDS.userB]
    );

    await client.query(
      `INSERT INTO merchants (id, owner_user_id, shop_name, contact_phone, status)
       VALUES ($1::uuid, $2::uuid, '测试商户A', '13800138000', 'active'),
              ($3::uuid, $4::uuid, '测试商户B', '13900139000', 'active')
       ON CONFLICT (owner_user_id) DO UPDATE SET shop_name = EXCLUDED.shop_name`,
      [IDS.merchantA, IDS.userA, IDS.merchantB, IDS.userB]
    );

    await client.query(
      `INSERT INTO stores (id, owner_user_id, name, address, is_active)
       VALUES ($1::uuid, $2::uuid, '测试门店A', '测试地址A', true),
              ($3::uuid, $4::uuid, '测试门店B', '测试地址B', true)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
      [IDS.storeA, IDS.userA, IDS.storeB, IDS.userB]
    );

    await client.query(
      `INSERT INTO business_profiles (owner_user_id, shop_name, contact_phone)
       VALUES ($1::uuid, '测试商户A', '13800138000'), ($2::uuid, '测试商户B', '13900139000')
       ON CONFLICT (owner_user_id) DO UPDATE SET shop_name = EXCLUDED.shop_name`,
      [IDS.userA, IDS.userB]
    );

    await client.query(
      `INSERT INTO product_types (id, store_id, name) VALUES ($1::uuid, $2::uuid, '套装')
       ON CONFLICT (id) DO NOTHING`,
      [IDS.productTypeA, IDS.storeA]
    );

    await client.query(
      `INSERT INTO inventory_items
        (id, store_id, product_code, style, product_type_id, color, size, current_stock, cost_price, sale_price)
       VALUES
        ($1::uuid, $2::uuid, 'SKU-HIGH', '高库存款', $3::uuid, '黑色', '100', 100, 50, 99),
        ($4::uuid, $2::uuid, 'SKU-LOW', '低库存款', $3::uuid, '白色', '110', 1, 30, 59),
        ($5::uuid, $6::uuid, 'SKU-B', '门店B款', $3::uuid, '红色', '100', 10, 40, 79)
       ON CONFLICT (id) DO UPDATE SET current_stock = EXCLUDED.current_stock`,
      [IDS.invHighStock, IDS.storeA, IDS.productTypeA, IDS.invLowStock, IDS.invStoreB, IDS.storeB]
    );

    await client.query(
      `INSERT INTO inventory_batches (id, store_id, inventory_item_id, qty_initial, qty_remaining, unit_cost, note)
       VALUES
        ($1::uuid, $2::uuid, $3::uuid, 100, 100, 50, 'seed-high'),
        ($4::uuid, $2::uuid, $5::uuid, 1, 1, 30, 'seed-low')
       ON CONFLICT (id) DO UPDATE SET qty_remaining = EXCLUDED.qty_remaining`,
      [IDS.batchHigh, IDS.storeA, IDS.invHighStock, IDS.batchLow, IDS.invLowStock]
    );

    await client.query(
      `INSERT INTO members (id, store_id, member_no, name, phone, balance, points_balance)
       VALUES ($1::uuid, $2::uuid, 'M001', '测试会员', '13800138001', 100, 50)
       ON CONFLICT (id) DO NOTHING`,
      [IDS.memberA, IDS.storeA]
    );

    await client.query("COMMIT");
    console.log("[seed-test-data] OK", IDS);
  } catch (e) {
    await client.query("ROLLBACK");
    console.error("[seed-test-data] FAIL", e);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

export { IDS };
main();
