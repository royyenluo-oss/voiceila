import { describe, expect, it } from "vitest";
import { enrichIncomingLines, enrichAllLinesInOrder } from "@/lib/inbound-recognition-enrich";
import { newInboundLine } from "@/lib/inbound-types";

describe("inbound-recognition-enrich", () => {
  it("propagates SKU/barcode by name match", () => {
    const existing = newInboundLine("t1");
    existing.productName = "同款上衣";
    existing.productCode = "SKU-100";
    existing.barcode = "690001";

    const incoming = newInboundLine("t1");
    incoming.productName = "同款上衣";

    const { lines, sameNameFilledCount } = enrichIncomingLines([existing], [incoming]);
    expect(lines[0].productCode).toBe("SKU-100");
    expect(lines[0].barcode).toBe("690001");
    expect(sameNameFilledCount).toBe(1);
  });

  it("does not cross-match different names", () => {
    const existing = newInboundLine("t1");
    existing.productName = "款式A";
    existing.productCode = "A001";

    const incoming = newInboundLine("t1");
    incoming.productName = "款式B";

    const { lines, sameNameFilledCount } = enrichIncomingLines([existing], [incoming]);
    expect(lines[0].productCode).toBe("");
    expect(sameNameFilledCount).toBe(0);
  });

  it("enrichAllLinesInOrder propagates sequentially", () => {
    const a = newInboundLine("t1");
    a.productName = "基础款";
    a.productCode = "BASE";

    const b = newInboundLine("t1");
    b.productName = "基础款";

    const { lines, sameNameFilledCount } = enrichAllLinesInOrder([a, b]);
    expect(lines[1].productCode).toBe("BASE");
    expect(sameNameFilledCount).toBe(1);
  });

  it("handles empty input", () => {
    const r = enrichAllLinesInOrder([]);
    expect(r.lines).toEqual([]);
    expect(r.sameNameFilledCount).toBe(0);
  });
});
