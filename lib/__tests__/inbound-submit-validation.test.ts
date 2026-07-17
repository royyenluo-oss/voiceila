import { describe, expect, it } from "vitest";
import { validateInboundSubmit } from "@/lib/inbound-submit-validation";
import { defaultInboundFieldDict } from "@/lib/inbound-field-dict";
import { newInboundLine } from "@/lib/inbound-types";

describe("inbound-submit-validation", () => {
  const dict = defaultInboundFieldDict("store-1");

  it("rejects empty list", () => {
    const errors = validateInboundSubmit([], dict);
    expect(errors.some((e) => e.fieldKey === "_global")).toBe(true);
  });

  it("requires sku, name, color, qty, cost", () => {
    const line = newInboundLine("t1");
    line.sizeQty["100"] = 1;
    const errors = validateInboundSubmit([line], dict);
    expect(errors.some((e) => e.fieldKey === "sku")).toBe(true);
    expect(errors.some((e) => e.fieldKey === "name")).toBe(true);
    expect(errors.some((e) => e.fieldKey === "color")).toBe(true);
    expect(errors.some((e) => e.fieldKey === "cost_price")).toBe(true);
  });

  it("passes valid line", () => {
    const line = newInboundLine("t1");
    line.productCode = "SKU1";
    line.productName = "测试商品";
    line.color = "黑";
    line.sizeQty["100"] = 2;
    line.costPrice = 50;
    const errors = validateInboundSubmit([line], dict);
    expect(errors).toHaveLength(0);
  });

  it("rejects zero qty line with content", () => {
    const line = newInboundLine("t1");
    line.productCode = "SKU1";
    line.productName = "测试";
    line.color = "黑";
    line.costPrice = 10;
    const errors = validateInboundSubmit([line], dict);
    expect(errors.some((e) => e.fieldKey === "size_qty")).toBe(true);
  });
});
