import { describe, expect, it } from "vitest";
import {
  BILLING_PLANS,
  calcProratedRefundFen,
  checkUsageQuota,
  getPlan,
  periodYm,
  priceFenFor,
} from "./plans";

describe("billing plans", () => {
  it("has free / wealth / ai_pro", () => {
    expect(BILLING_PLANS.map((p) => p.id)).toEqual(["free", "wealth", "ai_pro"]);
    expect(priceFenFor("wealth", "month")).toBe(1990);
    expect(priceFenFor("wealth", "year")).toBe(18800);
    expect(priceFenFor("ai_pro", "year")).toBe(59900);
  });

  it("free plan blocks when photo inbound used up", () => {
    const plan = getPlan("free");
    const r = checkUsageQuota(plan, { inbound_photo: 20, sales_photo: 0, ai_calls: 0 }, "inbound_photo");
    expect(r.ok).toBe(false);
    expect(r.code).toBe("QUOTA_EXCEEDED");
  });

  it("allows unlimited scan/type sales (no quota key)", () => {
    const plan = getPlan("free");
    expect(checkUsageQuota(plan, { inbound_photo: 99, sales_photo: 99, ai_calls: 99 }, "manual_sales").ok).toBe(
      true
    );
  });

  it("periodYm formats UTC month", () => {
    expect(periodYm(new Date("2026-07-25T03:00:00Z"))).toBe("2026-07");
  });

  it("prorated refund keeps unused time share", () => {
    const start = new Date("2026-01-01T00:00:00Z").getTime();
    const end = new Date("2026-02-01T00:00:00Z").getTime();
    const mid = new Date("2026-01-16T00:00:00Z").getTime();
    // ~半程：退约一半
    const fen = calcProratedRefundFen({
      amountFen: 10000,
      startsAtMs: start,
      endsAtMs: end,
      nowMs: mid,
    });
    expect(fen).toBeGreaterThan(4000);
    expect(fen).toBeLessThan(6000);
  });

  it("full unused period refunds full amount; expired refunds 0", () => {
    const start = new Date("2026-01-01T00:00:00Z").getTime();
    const end = new Date("2026-02-01T00:00:00Z").getTime();
    expect(
      calcProratedRefundFen({ amountFen: 18800, startsAtMs: start, endsAtMs: end, nowMs: start })
    ).toBe(18800);
    expect(
      calcProratedRefundFen({ amountFen: 18800, startsAtMs: start, endsAtMs: end, nowMs: end + 1 })
    ).toBe(0);
  });
});
