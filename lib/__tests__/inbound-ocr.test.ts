import { describe, expect, it } from "vitest";
import { parseInboundItemsFromOcrText } from "@/lib/inbound-ocr";

describe("inbound-ocr", () => {
  it("parses key-value OCR text", () => {
    const text = `商品名称: 测试款
商品编号: SKU001
颜色: 黑色
尺码: 100
数量: 3
成本价: 45`;
    const items = parseInboundItemsFromOcrText(text);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].productCode).toBe("SKU001");
    expect(items[0].style).toBe("测试款");
    expect(items[0].color).toBe("黑色");
    expect(items[0].quantity).toBe(3);
  });

  it("returns empty for blank text", () => {
    expect(parseInboundItemsFromOcrText("")).toEqual([]);
    expect(parseInboundItemsFromOcrText("   \n  ")).toEqual([]);
  });

  it("defaults quantity to 1 when style present", () => {
    const items = parseInboundItemsFromOcrText("商品名称: 仅名称");
    expect(items[0]?.quantity).toBe(1);
  });
});
