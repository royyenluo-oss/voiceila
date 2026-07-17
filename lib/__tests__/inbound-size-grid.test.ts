import { describe, expect, it } from "vitest";
import {
  normalizeLetterSize,
  detectSizeModeFromText,
  switchLineSizeMode,
  totalInboundQty,
} from "@/lib/inbound-size-grid";
import { newInboundLine } from "@/lib/inbound-types";

describe("inbound-size-grid", () => {
  it("normalizeLetterSize maps aliases", () => {
    expect(normalizeLetterSize("XXS")).toBe("XS");
    expect(normalizeLetterSize("XXXL")).toBe("3XL");
    expect(normalizeLetterSize("F")).toBe("均码");
    expect(normalizeLetterSize("M")).toBe("M");
  });

  it("detectSizeModeFromText", () => {
    expect(detectSizeModeFromText("M")).toBe("letter");
    expect(detectSizeModeFromText("100")).toBe("numeric");
  });

  it("switchLineSizeMode preserves mode switch structure", () => {
    const line = newInboundLine("t1");
    line.sizeQty["100"] = 5;
    const switched = switchLineSizeMode(line, "letter");
    expect(switched.sizeMode).toBe("letter");
    expect(totalInboundQty(switched)).toBe(0);
    switched.letterSizeQty.M = 5;
    expect(totalInboundQty(switched)).toBe(5);
  });

  it("returns null for unknown letter size", () => {
    expect(normalizeLetterSize("UNKNOWN")).toBeNull();
  });
});
