import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/inventory/search/route";
import { merchantSessionCookie } from "../helpers/cookies";
import { TEST_IDS } from "../helpers/db";

describe("GET /api/inventory/search", () => {
  it("returns 401 without session", async () => {
    const req = new NextRequest(`http://localhost/api/inventory/search?q=SKU&storeId=${TEST_IDS.storeA}`);
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it("searches own store inventory", async () => {
    const req = new NextRequest(`http://localhost/api/inventory/search?q=SKU-HIGH&storeId=${TEST_IDS.storeA}`, {
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA) },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
  });
});
