import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { createMerchantSessionToken } from "@/lib/auth/merchant-session-token";
import { MERCHANT_COOKIE_MAX_AGE, MERCHANT_SESSION_MS } from "@/lib/auth/session-activity";
import { getSessionUserId } from "@/lib/auth/session-user";

describe("session-activity (signed merchant cookie)", () => {
  const userId = "11111111-1111-4111-8111-111111111111";

  it("merchant session valid within 24h", async () => {
    const token = await createMerchantSessionToken(userId, MERCHANT_COOKIE_MAX_AGE);
    const req = new NextRequest("http://localhost/", {
      headers: { cookie: `voiceila_user_id=${token}` },
    });
    expect(await getSessionUserId(req)).toBe(userId);
  });

  it("merchant session expired after max age", async () => {
    const token = await createMerchantSessionToken(userId, -Math.floor(MERCHANT_SESSION_MS / 1000) - 10);
    const req = new NextRequest("http://localhost/", {
      headers: { cookie: `voiceila_user_id=${token}` },
    });
    expect(await getSessionUserId(req)).toBeNull();
  });
});
