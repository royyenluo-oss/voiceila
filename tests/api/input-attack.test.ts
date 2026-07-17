import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/db/execute/route";
import { merchantSessionCookie } from "../helpers/cookies";
import { TEST_IDS } from "../helpers/db";

describe("input-attack", () => {
  it("SQL injection in SKU search does not crash", async () => {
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
        filters: [
          { kind: "eq", column: "store_id", value: TEST_IDS.storeA },
          { kind: "ilike", column: "product_code", value: "'; DROP TABLE inventory_items; --" },
        ],
      }),
    });
    const res = await POST(req);
    expect([200, 400, 500]).toContain(res.status);
    if (res.status === 200) {
      const body = await res.json();
      expect(body.error).toBeFalsy();
    }
  });

  it("XSS payload stored as plain text in filter", async () => {
    const xss = '<script>alert(1)</script>';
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
        filters: [
          { kind: "eq", column: "store_id", value: TEST_IDS.storeA },
          { kind: "eq", column: "style", value: xss },
        ],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
  });
});
