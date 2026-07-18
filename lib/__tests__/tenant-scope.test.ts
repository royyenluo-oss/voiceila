import { describe, expect, it } from "vitest";
import { enforceTenantScope } from "@/lib/app-db/tenant-scope";
import { getTestPool, TEST_IDS } from "../../tests/helpers/db";

describe("tenant-scope", () => {
  const pool = getTestPool();

  it("denies ai_provider access", async () => {
    await expect(
      enforceTenantScope(pool, TEST_IDS.userA, {
        table: "ai_provider",
        operation: "select",
        filters: [],
      })
    ).rejects.toThrow(/不允许/);
  });

  it("injects store scope on inventory select", async () => {
    const scoped = await enforceTenantScope(pool, TEST_IDS.userA, {
      table: "inventory_items",
      operation: "select",
      filters: [],
    });
    const storeFilter = scoped.filters.find((f) => f.kind === "eq" && f.column === "store_id");
    expect(storeFilter).toBeTruthy();
    if (storeFilter?.kind === "eq") {
      expect(storeFilter.value).toBe(TEST_IDS.storeA);
    }
  });

  it("rejects cross-store write", async () => {
    await expect(
      enforceTenantScope(pool, TEST_IDS.userA, {
        table: "inventory_items",
        operation: "insert",
        filters: [],
        insertRows: [
          {
            store_id: TEST_IDS.storeB,
            product_code: "X",
            style: "x",
            color: "x",
            size: "100",
            current_stock: 1,
            cost_price: 1,
            sale_price: 1,
          },
        ],
      })
    ).rejects.toThrow(/无权|不允许/);
  });
});
