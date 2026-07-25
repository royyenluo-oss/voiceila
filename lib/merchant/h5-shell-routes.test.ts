import { describe, expect, it } from "vitest";
import { isH5TabRoute, shouldShowH5BottomNav } from "@/lib/merchant/h5-shell-routes";

describe("h5-shell-routes", () => {
  it("shows bottom nav only on tab roots", () => {
    expect(shouldShowH5BottomNav("/settings")).toBe(true);
    expect(shouldShowH5BottomNav("/dashboard")).toBe(true);
    expect(shouldShowH5BottomNav("/settings/shop")).toBe(false);
    expect(shouldShowH5BottomNav("/settings/industry")).toBe(false);
    expect(shouldShowH5BottomNav("/settings/address")).toBe(false);
    expect(shouldShowH5BottomNav("/settings/templates")).toBe(false);
    expect(shouldShowH5BottomNav("/settings/dict")).toBe(false);
    expect(shouldShowH5BottomNav("/settings/about")).toBe(false);
    expect(shouldShowH5BottomNav("/settings/help")).toBe(false);
    expect(shouldShowH5BottomNav("/settings/billing")).toBe(false);
  });

  it("treats settings subpaths as H5 tab area", () => {
    expect(isH5TabRoute("/settings/shop")).toBe(true);
  });
});
