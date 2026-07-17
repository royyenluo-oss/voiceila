import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canSendSms, storeSmsCode, verifySmsCode } from "@/lib/auth/sms-memory";

describe("sms-memory", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stores and verifies code", () => {
    storeSmsCode("13800138000", "123456");
    expect(verifySmsCode("13800138000", "123456")).toBe(true);
    expect(verifySmsCode("13800138000", "000000")).toBe(false);
  });

  it("A-07: enforces send interval", () => {
    const first = canSendSms("13800138001");
    expect(first.ok).toBe(true);
    const second = canSendSms("13800138001");
    expect(second.ok).toBe(false);
    expect(second.waitSec).toBeGreaterThan(0);
  });

  it("rejects wrong code", () => {
    storeSmsCode("13800138002", "111111");
    expect(verifySmsCode("13800138002", "wrong")).toBe(false);
  });
});
