import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import jpeg from "jpeg-js";
import { decodeBarcodeFromRgba } from "./decode-barcode-rgba";

describe("decodeBarcodeFromRgba", () => {
  it("decodes the fixture barcode image 123456.jpg", () => {
    const file = path.resolve(process.cwd(), "123456.jpg");
    const raw = fs.readFileSync(file);
    const img = jpeg.decode(raw, { useTArray: true, maxMemoryUsageInMB: 256 });
    const code = decodeBarcodeFromRgba(img.data, img.width, img.height);
    expect(code).toBe("4013V085010230");
  });
});
