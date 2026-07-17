import { describe, expect, it } from "vitest";
import { parseInventoryFromOcrText } from "@/lib/migrate-parsers";

describe("migrate-parsers", () => {
  it("parseInventoryFromOcrText extracts rows", () => {
    const text = `商品编号: INV1
款式: 迁移款
颜色: 蓝
尺码: 110
数量: 5
成本价: 20
售价: 39`;
    const rows = parseInventoryFromOcrText(text);
    expect(rows.length).toBeGreaterThanOrEqual(1);
    expect(rows[0].product_code).toBe("INV1");
    expect(rows[0].quantity).toBe(5);
  });
});
