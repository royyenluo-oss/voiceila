import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { createMerchantSessionToken } from "@/lib/auth/merchant-session-token";
import { MERCHANT_COOKIE_MAX_AGE } from "@/lib/auth/session-activity";
import { _resetCostGateForTest } from "@/lib/ai/cost-gate";

vi.mock("@/lib/db/pool", () => ({
  getPool: () => {
    throw new Error("db must not run for rate limit tests");
  },
}));

import { POST as ocrTagPost } from "@/app/api/ocr-tag/route";

async function sessionCookie(): Promise<string> {
  const token = await createMerchantSessionToken("11111111-1111-4111-8111-111111111111", MERCHANT_COOKIE_MAX_AGE);
  return `voiceila_user_id=${token}`;
}

const JPEG_HEAD = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

function makeFile(size = 1000): File {
  const buf = new Uint8Array(size);
  buf.set(JPEG_HEAD.subarray(0, Math.min(JPEG_HEAD.length, size)));
  return new File([buf], "test.jpg", { type: "image/jpeg" });
}

describe("paid AI rate limit (Task 8)", () => {
  beforeEach(() => {
    _resetCostGateForTest();
  });

  it("first request is not rate-limited", async () => {
    const cookie = await sessionCookie();
    const form = new FormData();
    form.append("file", makeFile());
    const req = new NextRequest("http://localhost/api/ocr-tag", {
      method: "POST",
      headers: { cookie },
      body: form,
    });
    const res = await ocrTagPost(req);
    expect(res.status).not.toBe(429);
  });

  it("returns 429 after exceeding user limit", async () => {
    const cookie = await sessionCookie();
    // Fire 31 requests (limit is 30/min)
    for (let i = 0; i < 30; i++) {
      const form = new FormData();
      form.append("file", makeFile());
      const req = new NextRequest("http://localhost/api/ocr-tag", {
        method: "POST",
        headers: { cookie },
        body: form,
      });
      await ocrTagPost(req);
    }
    // 31st should be rate-limited
    const form = new FormData();
    form.append("file", makeFile());
    const req = new NextRequest("http://localhost/api/ocr-tag", {
      method: "POST",
      headers: { cookie },
      body: form,
    });
    const res = await ocrTagPost(req);
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
  });
});
