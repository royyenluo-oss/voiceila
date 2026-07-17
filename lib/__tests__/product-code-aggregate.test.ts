import { describe, expect, it } from "vitest";
import { groupInventoryByProductCode } from "@/lib/product-code-aggregate";

describe("product-code-aggregate", () => {
  it("groups variants by product code", () => {
    const groups = groupInventoryByProductCode([
      { product_code: "A", style: "款1", current_stock: 2 },
      { product_code: "A", style: "款1", current_stock: 3 },
      { product_code: "B", style: "款2", current_stock: 1 },
    ]);
    expect(groups).toHaveLength(2);
    const a = groups.find((g) => g.productCode === "A");
    expect(a?.totalStock).toBe(5);
    expect(a?.variants).toHaveLength(2);
  });
});
