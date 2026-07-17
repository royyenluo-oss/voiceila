import { describe, expect, it } from "vitest";
import { getTestPool } from "../helpers/db";

describe("data-migration", () => {
  it("schema_migrations table has applied migrations", async () => {
    const pool = getTestPool();
    const r = await pool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM schema_migrations`
    );
    expect(Number(r.rows[0]?.count ?? 0)).toBeGreaterThan(0);
  });

  it("core tables exist after migrate", async () => {
    const pool = getTestPool();
    const r = await pool.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name IN ('inventory_items', 'sales_orders', 'merchants')
       ORDER BY table_name`
    );
    expect(r.rows.map((x) => x.table_name)).toEqual(["inventory_items", "merchants", "sales_orders"]);
  });
});
