import { describe, expect, it } from "vitest";

/** 与 route 内校验保持一致的轻量纯函数测试（避免起 Next） */
function isValidPickId(pickId: string): boolean {
  if (pickId.length < 16 || pickId.length > 80) return false;
  return /^[A-Za-z0-9_-]+$/.test(pickId);
}

describe("mp location-pick pickId gate", () => {
  it("accepts uuid-like pick ids", () => {
    expect(isValidPickId("a1b2c3d4-e5f6-7890-abcd-ef1234567890")).toBe(true);
    expect(isValidPickId("mp_1710000000000_abc12xyz")).toBe(true);
  });

  it("rejects short or weird ids", () => {
    expect(isValidPickId("short")).toBe(false);
    expect(isValidPickId("bad id with spaces!!!!!")).toBe(false);
  });
});
