import { describe, expect, it, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/db/execute/route";
import { merchantSessionCookie } from "../helpers/cookies";
import { reseedTestData, TEST_IDS } from "../helpers/db";

describe("POST /api/db/execute tenant isolation", () => {
  beforeEach(async () => {
    await reseedTestData();
  });

  it("A-04: rejects ai_provider table", async () => {
    const req = new NextRequest("http://localhost/api/db/execute", {
      method: "POST",
      headers: {
        cookie: await merchantSessionCookie(TEST_IDS.userA),
        "content-type": "application/json",
      },
      body: JSON.stringify({
        table: "ai_provider",
        operation: "select",
        columns: null,
        orderBy: [],
        filters: [],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error?.message).toMatch(/不允许/);
  });

  it("A-05: rejects cross-store insert", async () => {
    const req = new NextRequest("http://localhost/api/db/execute", {
      method: "POST",
      headers: {
        cookie: await merchantSessionCookie(TEST_IDS.userA),
        "content-type": "application/json",
      },
      body: JSON.stringify({
        table: "inventory_items",
        operation: "insert",
        columns: null,
        orderBy: [],
        filters: [],
        insertRows: [
          {
            store_id: TEST_IDS.storeB,
            product_code: "HACK",
            style: "x",
            color: "x",
            size: "100",
            current_stock: 1,
            cost_price: 1,
            sale_price: 1,
          },
        ],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("returns 401 without session", async () => {
    const req = new NextRequest("http://localhost/api/db/execute", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        table: "inventory_items",
        operation: "select",
        filters: [],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("allows select own store inventory", async () => {
    const req = new NextRequest("http://localhost/api/db/execute", {
      method: "POST",
      headers: {
        cookie: await merchantSessionCookie(TEST_IDS.userA),
        "content-type": "application/json",
      },
      body: JSON.stringify({
        table: "inventory_items",
        operation: "select",
        columns: null,
        orderBy: [],
        filters: [],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.error).toBeFalsy();
    expect(body.data?.length ?? 0).toBeGreaterThan(0);
  });
});
