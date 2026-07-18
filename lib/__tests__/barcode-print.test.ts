import { describe, expect, it } from "vitest";
import { buildBarcodePrintHtml } from "@/lib/barcode-print";

describe("barcode print injection removal (Task 10)", () => {
  it("escapes hostile script-closing tag in product codes", () => {
    const html = buildBarcodePrintHtml(
      [{ code: "</script><img src=x onerror=alert(1)>", title: "test" }],
      "Test Store"
    );
    const scriptDataMatch = html.match(/var codes = (\[.*?\]);/s);
    expect(scriptDataMatch).toBeTruthy();
    // Raw </script> must not appear inside the data — it would terminate the script element
    expect(scriptDataMatch![1]).not.toContain("</script>");
    expect(html).toContain("\\u003c");
  });

  it("does not use outerHTML concatenation for error path", () => {
    const hostile = "<img src=x onerror=alert(1)>";
    const html = buildBarcodePrintHtml([{ code: hostile, title: hostile }], hostile);
    expect(html).not.toContain("outerHTML");
    expect(html).toContain("textContent");
  });

  it("escapes ampersands and quotes in store name and title", () => {
    const html = buildBarcodePrintHtml(
      [{ code: "ABC", title: 'Test"Title' }],
      'Store&Name"'
    );
    expect(html).toContain("&amp;");
    expect(html).toContain("&quot;");
  });

  it("handles Unicode in product codes", () => {
    const html = buildBarcodePrintHtml(
      [{ code: "中文测试🎉", title: "测试商品" }],
      "测试店铺"
    );
    expect(html).toContain("中文测试");
  });

  it("returns empty string for empty items", () => {
    expect(buildBarcodePrintHtml([], "Store")).toBe("");
  });

  it("escapes U+2028 and U+2029 line separators in script data", () => {
    const html = buildBarcodePrintHtml(
      [{ code: "before\u2028after\u2029end", title: "t" }],
      "Store"
    );
    const scriptDataMatch = html.match(/var codes = (\[.*?\]);/s);
    expect(scriptDataMatch).toBeTruthy();
    expect(scriptDataMatch![1]).not.toContain("\u2028");
    expect(scriptDataMatch![1]).not.toContain("\u2029");
  });
});
