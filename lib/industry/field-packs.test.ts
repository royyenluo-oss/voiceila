import { describe, expect, it } from "vitest";
import {
  INDUSTRY_OPTIONS,
  DEFAULT_INDUSTRY_CODE,
  normalizeIndustryCode,
  getIndustryPack,
  buildDictItemsFromIndustryPack,
  isValidIndustryCode,
} from "@/lib/industry/field-packs";

describe("industry field packs", () => {
  it("exposes 8 registerable industries with clothing default", () => {
    expect(DEFAULT_INDUSTRY_CODE).toBe("clothing");
    expect(INDUSTRY_OPTIONS).toHaveLength(8);
    expect(INDUSTRY_OPTIONS[0]?.code).toBe("clothing");
    expect(INDUSTRY_OPTIONS.map((o) => o.code)).toEqual([
      "clothing",
      "hardware",
      "beauty",
      "snacks",
      "digital_3c",
      "general",
      "building",
      "maternity",
    ]);
  });

  it("normalizeIndustryCode defaults to clothing and maps legacy other → general", () => {
    expect(normalizeIndustryCode("")).toBe("clothing");
    expect(normalizeIndustryCode("unknown")).toBe("clothing");
    expect(normalizeIndustryCode("OTHER")).toBe("general");
    expect(normalizeIndustryCode("beauty")).toBe("beauty");
  });

  it("isValidIndustryCode accepts only the 8 packs", () => {
    expect(isValidIndustryCode("clothing")).toBe(true);
    expect(isValidIndustryCode("other")).toBe(false);
    expect(isValidIndustryCode("")).toBe(false);
  });

  it("getIndustryPack(clothing) has apparel defaults", () => {
    const pack = getIndustryPack("clothing");
    expect(pack.name).toBe("服装");
    expect(pack.default_visible_keys).toEqual(
      expect.arrayContaining(["image", "sku", "name", "category", "size", "color", "barcode", "cost_price", "sale_price", "brand"])
    );
  });

  it("buildDictItemsFromIndustryPack seeds only simplified visible fields with presets", () => {
    const items = buildDictItemsFromIndustryPack("store-1", "clothing");
    expect(items.length).toBeGreaterThanOrEqual(10);
    expect(items.every((i) => i.store_id === "store-1")).toBe(true);
    expect(items.map((i) => i.field_key)).toEqual(
      getIndustryPack("clothing").default_visible_keys
    );
    const color = items.find((i) => i.field_key === "color");
    expect(color?.field_label).toBe("颜色");
    expect(color?.control_type).toBe("combobox");
    expect(color?.option_pool).toMatch(/花灰/);
    expect(color?.option_pool).toMatch(/黑色/);
    const sku = items.find((i) => i.field_key === "sku");
    expect(sku?.control_type).toBe("input");
    expect(sku?.data_type).toBe("text");
    // sort_order 从 1 递增
    expect(items.map((i) => i.sort_order)).toEqual(items.map((_, idx) => idx + 1));
  });

  it("buildDictItemsFromIndustryPack for snacks has no size/color in simplified set", () => {
    const keys = buildDictItemsFromIndustryPack("s2", "snacks").map((i) => i.field_key);
    expect(keys).toContain("production_date");
    expect(keys).toContain("expiry_date");
    expect(keys).not.toContain("color");
    expect(keys).not.toContain("size");
  });
});
