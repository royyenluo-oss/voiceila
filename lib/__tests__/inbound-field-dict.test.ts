import { describe, expect, it } from "vitest";
import {
  validateDictValue,
  syncLineLegacyFromDict,
  collectLearnValues,
} from "@/lib/inbound-field-dict";
import { newInboundLine } from "@/lib/inbound-types";

describe("inbound-field-dict", () => {
  it("validateDictValue checks types", () => {
    expect(validateDictValue("number", "12.5")).toBeNull();
    expect(validateDictValue("number", "abc")).toMatch(/数字/);
    expect(validateDictValue("text", "hello")).toBeNull();
  });

  it("syncLineLegacyFromDict copies dict to legacy fields", () => {
    const line = newInboundLine("t1", undefined, {
      sku: "S1",
      name: "名称",
      color: "红",
      cost_price: "99",
    });
    syncLineLegacyFromDict(line);
    expect(line.productCode).toBe("S1");
    expect(line.productName).toBe("名称");
    expect(line.color).toBe("红");
    expect(line.costPrice).toBe(99);
  });

  it("collectLearnValues gathers new combobox options", () => {
    const line = newInboundLine("t1");
    line.dictFields.color = "新颜色";
    const learned = collectLearnValues(
      [{ field_key: "color", control_type: "combobox", option_pool: "黑,白" } as never],
      [line]
    );
    expect(learned.get("color")).toContain("新颜色");
  });
});
