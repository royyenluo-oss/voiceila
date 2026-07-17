import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/orders/list/route";
import { POST } from "@/app/api/db/execute/route";
import { merchantSessionCookie } from "../helpers/cookies";
import { TEST_IDS } from "../helpers/db";

describe("privilege-escalation / tenant isolation", () => {
  it("user A cannot list store B orders", async () => {
    const req = new NextRequest(`http://localhost/api/orders/list?storeId=${TEST_IDS.storeB}`, {
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA) },
    });
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it("user B cannot read store A inventory via db gateway", async () => {
    const req = new NextRequest("http://localhost/api/db/execute", {
      method: "POST",
      headers: {
        cookie: await merchantSessionCookie(TEST_IDS.userB),
        "content-type": "application/json",
      },
      body: JSON.stringify({
        table: "inventory_items",
        operation: "select",
        columns: null,
        orderBy: [],
        filters: [{ kind: "eq", column: "store_id", value: TEST_IDS.storeA }],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });
});
