import { describe, expect, it } from "vitest";
import { consumeFifoBatches, addReturnBatch } from "@/lib/fifo-batches";
import type { AppDbClient } from "@/lib/app-db/client";

function mockClient(rows: { id: string; qty_remaining: number }[]) {
  const batches = rows.map((r) => ({ ...r }));
  const client: AppDbClient = {
    from(table: string) {
      const state: Record<string, unknown> = { table, filters: {} as Record<string, unknown> };
      const api = {
        select() {
          return api;
        },
        eq(col: string, val: unknown) {
          state.filters[col] = val;
          return api;
        },
        gt(col: string, val: number) {
          state.filters[`${col}_gt`] = val;
          return api;
        },
        order() {
          return api;
        },
        async then(resolve: (v: { data: typeof batches; error: null }) => void) {
          if (state.table === "inventory_batches") {
            resolve({ data: batches.filter((b) => b.qty_remaining > 0), error: null });
          } else {
            resolve({ data: [], error: null });
          }
        },
        update(patch: { qty_remaining: number }) {
          return {
            eq(_col: string, id: string) {
              const row = batches.find((b) => b.id === id);
              if (row) row.qty_remaining = patch.qty_remaining;
              return Promise.resolve({ error: null });
            },
          };
        },
        insert() {
          return Promise.resolve({ error: null });
        },
      };
      return api;
    },
  } as unknown as AppDbClient;
  return { client, batches };
}

describe("fifo-batches", () => {
  it("consumeFifoBatches deducts FIFO order", async () => {
    const { client, batches } = mockClient([
      { id: "b1", qty_remaining: 2 },
      { id: "b2", qty_remaining: 5 },
    ]);
    const r = await consumeFifoBatches(client, "item-1", 4);
    expect(r.ok).toBe(true);
    expect(r.leftover).toBe(0);
    expect(batches[0].qty_remaining).toBe(0);
    expect(batches[1].qty_remaining).toBe(3);
  });

  it("returns leftover when insufficient stock", async () => {
    const { client } = mockClient([{ id: "b1", qty_remaining: 1 }]);
    const r = await consumeFifoBatches(client, "item-1", 3);
    expect(r.ok).toBe(true);
    expect(r.leftover).toBe(2);
  });

  it("addReturnBatch skips zero qty", async () => {
    const { client } = await (async () => {
      const m = mockClient([]);
      const r = await addReturnBatch(m.client, "s1", "i1", 0, 10, "note");
      expect(r.ok).toBe(true);
      return m;
    })();
    void client;
  });
});
