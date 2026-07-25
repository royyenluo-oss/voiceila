import { describe, expect, it } from "vitest";
import { listCityLabels, listDistrictLabels, listProvinceLabels } from "@/lib/china-region";

describe("china-region cascade lists", () => {
  it("lists provinces including 上海市", () => {
    const ps = listProvinceLabels();
    expect(ps.length).toBeGreaterThan(20);
    expect(ps).toContain("上海市");
  });

  it("lists cities under 浙江省 and districts under 杭州市", () => {
    const cities = listCityLabels("浙江省");
    expect(cities).toContain("杭州市");
    const districts = listDistrictLabels("浙江省", "杭州市");
    expect(districts.length).toBeGreaterThan(3);
  });
});
