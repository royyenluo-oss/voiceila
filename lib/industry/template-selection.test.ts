import { describe, expect, it } from "vitest";
import {
  buildDictFromSelectedKeys,
  getCoreFixedKeys,
  listTemplateChips,
  toggleTemplateKey,
} from "@/lib/industry/template-selection";

describe("template-selection", () => {
  it("core fixed keys include sku and name and are locked", () => {
    const core = getCoreFixedKeys();
    expect(core).toEqual(expect.arrayContaining(["sku", "name", "image"]));
    const chips = listTemplateChips("clothing", ["sku", "name", "color"]);
    const sku = chips.find((c) => c.key === "sku");
    expect(sku?.locked).toBe(true);
    expect(sku?.selected).toBe(true);
  });

  it("lists industry full catalog chips with selection state", () => {
    const chips = listTemplateChips("clothing", ["sku", "name", "color"]);
    expect(chips.length).toBeGreaterThan(5);
    expect(chips.find((c) => c.key === "color")?.selected).toBe(true);
    expect(chips.find((c) => c.key === "size")?.selected).toBe(false);
  });

  it("toggle refuses to remove locked core keys", () => {
    const next = toggleTemplateKey(["sku", "name", "image", "color"], "sku");
    expect(next.sort()).toEqual(["color", "image", "name", "sku"].sort());
  });

  it("toggle adds and removes optional keys", () => {
    expect(toggleTemplateKey(["sku", "name", "image"], "color").sort()).toEqual(
      ["color", "image", "name", "sku"].sort()
    );
    expect(toggleTemplateKey(["sku", "name", "image", "color"], "color").sort()).toEqual(
      ["image", "name", "sku"].sort()
    );
  });

  it("buildDictFromSelectedKeys keeps core + selected and applies presets", () => {
    const rows = buildDictFromSelectedKeys("store-1", "clothing", [
      "sku",
      "name",
      "color",
      "size",
    ]);
    expect(rows.map((r) => r.field_key)).toEqual(
      expect.arrayContaining(["sku", "name", "color", "size"])
    );
    const color = rows.find((r) => r.field_key === "color");
    expect(color?.option_pool.length).toBeGreaterThan(0);
    expect(color?.field_label).toBe("颜色");
  });

  it("labels style as 款式 not English", () => {
    const chips = listTemplateChips("clothing", ["sku", "name", "image", "style"]);
    expect(chips.find((c) => c.key === "style")?.label).toBe("款式");
    const rows = buildDictFromSelectedKeys("store-1", "clothing", ["style"]);
    expect(rows.find((r) => r.field_key === "style")?.field_label).toBe("款式");
  });
});
