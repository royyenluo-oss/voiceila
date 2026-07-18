import { describe, expect, it } from "vitest";
import { calculateBackoffMs, JOB_DEFAULT_MAX_ATTEMPTS, JOB_LEASE_SECONDS } from "@/lib/platform/jobs/types";

describe("job backoff (P4.1)", () => {
  it("calculates exponential backoff", () => {
    const b1 = calculateBackoffMs(1);
    const b2 = calculateBackoffMs(2);
    const b3 = calculateBackoffMs(3);
    // Base is 5s, 10s, 20s (before jitter)
    expect(b1).toBeGreaterThanOrEqual(5_000);
    expect(b1).toBeLessThan(6_000);
    expect(b2).toBeGreaterThanOrEqual(10_000);
    expect(b2).toBeLessThan(12_000);
    expect(b3).toBeGreaterThanOrEqual(20_000);
  });

  it("caps at max backoff", () => {
    const b = calculateBackoffMs(20);
    expect(b).toBeLessThanOrEqual(330_000); // 300s + 10% jitter
  });

  it("has sensible defaults", () => {
    expect(JOB_DEFAULT_MAX_ATTEMPTS).toBe(3);
    expect(JOB_LEASE_SECONDS).toBe(120);
  });
});
