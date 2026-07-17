import pg from "pg";
import { TEST_IDS } from "./test-ids";

let pool: pg.Pool | null = null;

export function getTestPool(): pg.Pool {
  if (!pool) {
    const url =
      process.env.DATABASE_URL?.trim() ||
      process.env.DATABASE_URL_TEST?.trim() ||
      "postgresql://postgres:zhihong0510@127.0.0.1:5432/voiceila_test";
    pool = new pg.Pool({ connectionString: url, max: 5 });
  }
  return pool;
}

export async function withTestTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await getTestPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("ROLLBACK");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function reseedTestData(): Promise<void> {
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync("node", ["scripts/seed-test-data.mjs"], {
    cwd: process.cwd(),
    stdio: "pipe",
    env: process.env,
  });
  if (r.status !== 0) {
    throw new Error(r.stderr?.toString() || "seed failed");
  }
}

export async function getInventoryStock(itemId: string): Promise<number> {
  const r = await getTestPool().query<{ current_stock: number }>(
    `SELECT current_stock FROM inventory_items WHERE id = $1::uuid`,
    [itemId]
  );
  return Number(r.rows[0]?.current_stock ?? -1);
}

export { TEST_IDS };
