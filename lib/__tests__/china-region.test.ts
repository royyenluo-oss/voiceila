import { describe, expect, it } from "vitest";
import { getPreferredDefaultRegion } from "@/lib/china-region";

describe("china-region", () => {
  it("returns a valid region triple", () => {
    const r = getPreferredDefaultRegion();
    expect(r.province.length).toBeGreaterThan(0);
    expect(r.city.length).toBeGreaterThan(0);
    expect(r.district.length).toBeGreaterThan(0);
  });
});
