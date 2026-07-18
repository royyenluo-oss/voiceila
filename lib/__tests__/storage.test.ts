import { describe, expect, it } from "vitest";
import { generateObjectKey } from "@/lib/platform/storage/types";

describe("storage adapter (P3.5)", () => {
  it("generates tenant-prefixed random keys", () => {
    const key1 = generateObjectKey("store/abc123", "jpg");
    const key2 = generateObjectKey("store/abc123", "jpg");
    expect(key1).toMatch(/^store\/abc123\/[a-f0-9-]+\.jpg$/);
    expect(key1).not.toBe(key2);
  });

  it("preserves extension", () => {
    const key = generateObjectKey("staff/photos", "png");
    expect(key.endsWith(".png")).toBe(true);
  });

  it("uses tenant prefix for organization", () => {
    const key = generateObjectKey("tenant/xyz/products", "webp");
    expect(key.startsWith("tenant/xyz/products/")).toBe(true);
  });
});
