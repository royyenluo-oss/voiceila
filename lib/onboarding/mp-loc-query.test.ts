import { describe, expect, it } from "vitest";
import { parseMpLocQueryParam } from "@/lib/onboarding/mp-loc-query";

describe("parseMpLocQueryParam", () => {
  it("parses encoded JSON payload", () => {
    const raw = encodeURIComponent(
      JSON.stringify({
        pickId: "abc",
        poiName: "测试店",
        address: "上海市浦东新区世纪大道1号",
        latitude: 31.2,
        longitude: 121.5,
      })
    );
    const p = parseMpLocQueryParam(raw);
    expect(p?.address).toContain("浦东");
    expect(p?.latitude).toBe(31.2);
  });

  it("rejects invalid payload", () => {
    expect(parseMpLocQueryParam("not-json")).toBeNull();
    expect(parseMpLocQueryParam(encodeURIComponent(JSON.stringify({ address: "x" })))).toBeNull();
  });
});
