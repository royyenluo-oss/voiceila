import { describe, expect, it, vi, afterEach } from "vitest";
import { Deadline } from "@/lib/platform/deadline";

afterEach(() => {
  vi.useRealTimers();
});

describe("Deadline (Task 9)", () => {
  it("reports remaining time before expiry", () => {
    const d = Deadline.after(10_000);
    expect(d.remainingMs()).toBeLessThanOrEqual(10_000);
    expect(d.remainingMs()).toBeGreaterThan(9_000);
    d.clear();
  });

  it("reports 0 after clear", () => {
    const d = Deadline.after(10_000);
    d.clear();
    expect(d.remainingMs()).toBe(0);
  });

  it("throwIfExpired does not throw before expiry", () => {
    const d = Deadline.after(10_000);
    expect(() => d.throwIfExpired()).not.toThrow();
    d.clear();
  });

  it("expires after the timeout", async () => {
    vi.useFakeTimers();
    const d = Deadline.after(1000);
    vi.advanceTimersByTime(1001);
    expect(d.isExpired()).toBe(true);
    expect(() => d.throwIfExpired()).toThrow(/DEADLINE_EXPIRED/);
    expect(d.remainingMs()).toBe(0);
    d.clear();
  });

  it("attemptMs caps at remaining time", () => {
    vi.useFakeTimers();
    const d = Deadline.after(10_000);
    vi.advanceTimersByTime(3_000);
    // 7s remaining, cap 5s → 5s
    expect(d.attemptMs(5_000)).toBe(5_000);
    // 7s remaining, cap 10s → 7s
    expect(d.attemptMs(10_000)).toBe(7_000);
    d.clear();
  });

  it("attemptMs returns 0 after expiry", () => {
    vi.useFakeTimers();
    const d = Deadline.after(1000);
    vi.advanceTimersByTime(1001);
    expect(d.attemptMs(5_000)).toBe(0);
    d.clear();
  });

  it("signal is aborted after expiry", () => {
    vi.useFakeTimers();
    const d = Deadline.after(1000);
    expect(d.signal().aborted).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(d.signal().aborted).toBe(true);
    d.clear();
  });
});
