import { describe, expect, it } from "vitest";
import { mergeDraftLines, flattenLinesForSave, ocrItemToLine } from "@/lib/inbound-merge";
import { newInboundLine } from "@/lib/inbound-types";

describe("inbound-merge", () => {
  const typeId = "type-1";

  it("mergeDraftLines accumulates qty by SKU+color+style", () => {
    const a = newInboundLine(typeId);
    a.productCode = "SKU1";
    a.color = "黑";
    a.style = "款A";
    a.sizeQty["100"] = 2;

    const b = newInboundLine(typeId);
    b.productCode = "SKU1";
    b.color = "黑";
    b.style = "款A";
    b.sizeQty["100"] = 3;
    b.sizeQty["110"] = 1;

    const merged = mergeDraftLines([a, b]);
    expect(merged).toHaveLength(1);
    expect(merged[0].sizeQty["100"]).toBe(5);
    expect(merged[0].sizeQty["110"]).toBe(1);
  });

  it("flattenLinesForSave expands size rows", () => {
    const line = newInboundLine(typeId);
    line.productCode = "SKU1";
    line.productName = "名称";
    line.color = "白";
    line.sizeQty["100"] = 2;
    line.sizeQty["110"] = 0;
    line.costPrice = 10;
    const flat = flattenLinesForSave([line]);
    expect(flat).toHaveLength(1);
    expect(flat[0].size).toBe("100");
    expect(flat[0].quantity).toBe(2);
  });

  it("handles empty array", () => {
    expect(mergeDraftLines([])).toEqual([]);
    expect(flattenLinesForSave([])).toEqual([]);
  });

  it("ocrItemToLine maps OCR item", () => {
    const line = ocrItemToLine(
      { productCode: "P1", style: "款式", color: "红", size: "100", quantity: 2, costPrice: 9 },
      typeId
    );
    expect(line.productCode).toBe("P1");
    expect(line.sizeQty["100"]).toBe(2);
    expect(line.costPrice).toBe(9);
  });
});
