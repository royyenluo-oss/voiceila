import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createAdminSessionToken, parseAdminSessionToken } from "@/lib/auth/admin-session-token";

describe("admin-session-token", () => {
  const prev = process.env.VOICEILA_SESSION_SECRET;
  beforeAll(() => {
    process.env.VOICEILA_SESSION_SECRET = "test-secret";
  });
  afterAll(() => {
    process.env.VOICEILA_SESSION_SECRET = prev;
  });

  it("roundtrips valid token", async () => {
    const token = await createAdminSessionToken("13800138000", 3600);
    const parsed = await parseAdminSessionToken(token);
    expect(parsed?.phone).toBe("13800138000");
  });

  it("rejects tampered token", async () => {
    const token = await createAdminSessionToken("13800138000", 3600);
    const bad = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
    const parsed = await parseAdminSessionToken(bad);
    expect(parsed).toBeNull();
  });
});
