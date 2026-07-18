import { describe, expect, it, vi } from "vitest";

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return {
    ...actual,
    randomInt: vi.fn(actual.randomInt),
    randomBytes: vi.fn(actual.randomBytes),
  };
});

import { randomInt, randomBytes } from "node:crypto";
import { generateInviteCode } from "@/lib/platform/staff-registry";
import { buildOutTradeNo } from "@/lib/wechat-pay/auth-code";

describe("cryptographic business identifiers (Task 5)", () => {
  it("generateInviteCode returns 8 chars from the expected alphabet", () => {
    const code = generateInviteCode();
    expect(code).toHaveLength(8);
    expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/);
  });

  it("generateInviteCode uses crypto.randomInt not Math.random", () => {
    vi.mocked(randomInt).mockClear();
    generateInviteCode();
    expect(randomInt).toHaveBeenCalled();
  });

  it("generateInviteCode produces high-entropy unique values", () => {
    const codes = new Set<string>();
    for (let i = 0; i < 10000; i++) {
      codes.add(generateInviteCode());
    }
    expect(codes.size).toBeGreaterThan(9900);
  });

  it("buildOutTradeNo returns at most 32 uppercase ASCII chars", () => {
    const no = buildOutTradeNo();
    expect(no.length).toBeLessThanOrEqual(32);
    expect(no).toMatch(/^[A-Z0-9]+$/);
  });

  it("buildOutTradeNo uses crypto.randomBytes not Math.random", () => {
    vi.mocked(randomBytes).mockClear();
    buildOutTradeNo();
    expect(randomBytes).toHaveBeenCalled();
  });

  it("buildOutTradeNo respects custom prefix", () => {
    const no = buildOutTradeNo("WX");
    expect(no.startsWith("WX")).toBe(true);
  });
});
