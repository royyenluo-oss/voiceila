import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/orders/list/route";
import { merchantSessionCookie } from "../helpers/cookies";
import { TEST_IDS } from "../helpers/db";

describe("GET /api/orders/list", () => {
  it("A-06: returns 401 without cookie", async () => {
    const req = new NextRequest(`http://localhost/api/orders/list?storeId=${TEST_IDS.storeA}`);
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("returns orders for own store", async () => {
    const req = new NextRequest(`http://localhost/api/orders/list?storeId=${TEST_IDS.storeA}`, {
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA) },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(Array.isArray(body.orders)).toBe(true);
  });

  it("rejects cross-store access", async () => {
    const req = new NextRequest(`http://localhost/api/orders/list?storeId=${TEST_IDS.storeB}`, {
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA) },
    });
    const res = await GET(req);
    expect(res.status).toBe(403);
  });
});
