import { describe, expect, it } from "vitest";
import { narrowSalesHits, parseSalesUtterance, resolveSalesHits } from "./sales-resolve";

describe("sales-resolve", () => {
  it("parses qty from 套装1件", () => {
    expect(parseSalesUtterance("套装1件")).toEqual({ query: "套装", qty: 1 });
    expect(parseSalesUtterance("连衣裙 2")).toEqual({ query: "连衣裙", qty: 2 });
    expect(parseSalesUtterance("AI009 x3")).toEqual({ query: "AI009", qty: 3 });
  });

  it("single hit goes direct", () => {
    const r = resolveSalesHits("套装", 1, [
      { id: "1", product_code: "A", style: "套装", color: "黑", size: "M", current_stock: 3, sale_price: 99 },
    ]);
    expect(r.kind).toBe("single");
  });

  it("multi same sku asks color/size", () => {
    const r = resolveSalesHits("套装", 1, [
      { id: "1", product_code: "A", style: "套装", color: "黑", size: "M", current_stock: 3, sale_price: 99 },
      { id: "2", product_code: "A", style: "套装", color: "白", size: "L", current_stock: 2, sale_price: 99 },
    ]);
    expect(r.kind).toBe("multi");
    if (r.kind === "multi") expect(r.hint).toMatch(/规格|颜色/);
  });

  it("narrows by color size", () => {
    const items = [
      { id: "1", product_code: "A", style: "套装", color: "黑", size: "M", current_stock: 3, sale_price: 99 },
      { id: "2", product_code: "A", style: "套装", color: "白", size: "L", current_stock: 2, sale_price: 99 },
    ];
    expect(narrowSalesHits(items, "黑 M")).toHaveLength(1);
  });
});
