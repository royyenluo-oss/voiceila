import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMerchantSessionToken, parseMerchantSessionToken } from "@/lib/auth/merchant-session-token";

describe("merchant-session-token", () => {
  const prev = process.env.VOICEILA_SESSION_SECRET;
  const userId = "11111111-1111-4111-8111-111111111111";

  beforeAll(() => {
    process.env.VOICEILA_SESSION_SECRET = "test-secret";
  });
  afterAll(() => {
    process.env.VOICEILA_SESSION_SECRET = prev;
  });

  it("roundtrips valid token", async () => {
    const token = await createMerchantSessionToken(userId, 3600);
    const parsed = await parseMerchantSessionToken(token);
    expect(parsed?.userId).toBe(userId);
  });

  it("rejects tampered token", async () => {
    const token = await createMerchantSessionToken(userId, 3600);
    const bad = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    const parsed = await parseMerchantSessionToken(bad);
    expect(parsed).toBeNull();
  });

  it("rejects plain UUID cookie (legacy)", async () => {
    const parsed = await parseMerchantSessionToken(userId);
    expect(parsed).toBeNull();
  });
});
