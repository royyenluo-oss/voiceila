import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/product-images/raw/[storeId]/[filename]/route";
import { merchantSessionCookie } from "../helpers/cookies";
import { TEST_IDS } from "../helpers/db";

describe("GET /api/product-images/raw", () => {
  it("A-08: cross-store returns 403", async () => {
    const req = new NextRequest(
      `http://localhost/api/product-images/raw/${TEST_IDS.storeB}/test.jpg`,
      { headers: { cookie: await merchantSessionCookie(TEST_IDS.userA) } }
    );
    const res = await GET(req, { params: Promise.resolve({ storeId: TEST_IDS.storeB, filename: "test.jpg" }) });
    expect(res.status).toBe(403);
  });

  it("rejects path traversal", async () => {
    const req = new NextRequest(
      `http://localhost/api/product-images/raw/${TEST_IDS.storeA}/..%2F..%2Fetc%2Fpasswd`,
      { headers: { cookie: await merchantSessionCookie(TEST_IDS.userA) } }
    );
    const res = await GET(req, {
      params: Promise.resolve({ storeId: TEST_IDS.storeA, filename: "../secret" }),
    });
    expect(res.status).toBe(400);
  });
});
