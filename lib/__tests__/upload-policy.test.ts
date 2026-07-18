import { describe, expect, it } from "vitest";
import {
  assertImageUpload,
  assertBatchLimits,
  detectImageFormat,
  UploadPolicyError,
  type UploadLimits,
} from "@/lib/uploads/policy";

const JPEG_HEAD = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const WEBP_HEAD = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
const BOGUS_HEAD = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]);

const LIMIT_1MB: UploadLimits = { maxSizeBytes: 1024 * 1024 };

function makeBlob(head: Buffer, size: number, type = "image/jpeg"): Blob {
  const buf = Buffer.alloc(size, 0);
  head.copy(buf, 0, 0, Math.min(head.length, size));
  return new Blob([buf], { type });
}

describe("detectImageFormat", () => {
  it("detects JPEG", () => {
    expect(detectImageFormat(JPEG_HEAD)).toBe("jpeg");
  });
  it("detects PNG", () => {
    expect(detectImageFormat(PNG_HEAD)).toBe("png");
  });
  it("detects WebP", () => {
    expect(detectImageFormat(WEBP_HEAD)).toBe("webp");
  });
  it("returns null for unknown", () => {
    expect(detectImageFormat(BOGUS_HEAD)).toBeNull();
  });
});

describe("assertImageUpload", () => {
  it("accepts valid JPEG within size", async () => {
    const blob = makeBlob(JPEG_HEAD, 1000);
    await expect(assertImageUpload(blob, LIMIT_1MB)).resolves.toBe("jpeg");
  });

  it("accepts valid PNG within size", async () => {
    const blob = makeBlob(PNG_HEAD, 1000, "image/png");
    await expect(assertImageUpload(blob, LIMIT_1MB)).resolves.toBe("png");
  });

  it("accepts valid WebP within size", async () => {
    const blob = makeBlob(WEBP_HEAD, 1000, "image/webp");
    await expect(assertImageUpload(blob, LIMIT_1MB)).resolves.toBe("webp");
  });

  it("rejects empty file with 400", async () => {
    const blob = new Blob([], { type: "image/jpeg" });
    await expect(assertImageUpload(blob, LIMIT_1MB)).rejects.toMatchObject({
      code: "EMPTY_FILE",
      status: 400,
    });
  });

  it("rejects over-limit size with 413", async () => {
    const blob = makeBlob(JPEG_HEAD, 2048);
    await expect(assertImageUpload(blob, { maxSizeBytes: 1024 })).rejects.toMatchObject({
      code: "FILE_TOO_LARGE",
      status: 413,
    });
  });

  it("rejects unsupported magic bytes with 415 despite image MIME", async () => {
    const blob = makeBlob(BOGUS_HEAD, 1000, "image/jpeg");
    await expect(assertImageUpload(blob, LIMIT_1MB)).rejects.toMatchObject({
      code: "UNSUPPORTED_IMAGE",
      status: 415,
    });
  });

  it("rejects format not in allowedFormats", async () => {
    const blob = makeBlob(JPEG_HEAD, 1000);
    await expect(
      assertImageUpload(blob, { maxSizeBytes: 1024 * 1024, allowedFormats: ["png"] })
    ).rejects.toMatchObject({ code: "UNSUPPORTED_IMAGE", status: 415 });
  });
});

describe("assertBatchLimits", () => {
  it("accepts within file count and total size", () => {
    const files = [new File(["a"], "1.jpg"), new File(["bb"], "2.jpg")];
    expect(() => assertBatchLimits(files, { maxFiles: 4, maxTotalBytes: 20 })).not.toThrow();
  });

  it("rejects too many files with 413", () => {
    const files = [1, 2, 3, 4, 5].map((i) => new File(["x"], `${i}.jpg`));
    expect(() => assertBatchLimits(files, { maxFiles: 4, maxTotalBytes: 100 })).toThrow(
      UploadPolicyError
    );
    try {
      assertBatchLimits(files, { maxFiles: 4, maxTotalBytes: 100 });
    } catch (e) {
      expect((e as UploadPolicyError).code).toBe("TOO_MANY_FILES");
      expect((e as UploadPolicyError).status).toBe(413);
    }
  });

  it("rejects aggregate size overflow with 413", () => {
    const files = [new File(["x".repeat(15)], "1.jpg"), new File(["x".repeat(10)], "2.jpg")];
    expect(() => assertBatchLimits(files, { maxFiles: 4, maxTotalBytes: 20 })).toThrow(
      UploadPolicyError
    );
    try {
      assertBatchLimits(files, { maxFiles: 4, maxTotalBytes: 20 });
    } catch (e) {
      expect((e as UploadPolicyError).code).toBe("BATCH_TOO_LARGE");
      expect((e as UploadPolicyError).status).toBe(413);
    }
  });
});
