import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { createMerchantSessionToken } from "@/lib/auth/merchant-session-token";
import { MERCHANT_COOKIE_MAX_AGE } from "@/lib/auth/session-activity";

vi.mock("@/lib/db/pool", () => ({
  getPool: () => {
    throw new Error("db must not run for upload guard tests");
  },
}));

import { POST as productImagesPost } from "@/app/api/product-images/route";
import { POST as ocrTagPost } from "@/app/api/ocr-tag/route";
import { POST as migrateTextPost } from "@/app/api/migrate/ocr-text/route";

async function sessionCookie(): Promise<string> {
  const token = await createMerchantSessionToken("11111111-1111-4111-8111-111111111111", MERCHANT_COOKIE_MAX_AGE);
  return `voiceila_user_id=${token}`;
}

const JPEG_HEAD = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const BOGUS_HEAD = new Uint8Array([0x00, 0x01, 0x02, 0x03]);

function makeFile(head: Uint8Array, size: number, name = "test.jpg", type = "image/jpeg"): File {
  const buf = new Uint8Array(size);
  buf.set(head.subarray(0, Math.min(head.length, size)));
  return new File([buf], name, { type });
}

describe("upload guards (Task 6)", () => {
  it("product-images rejects oversized file with 413", async () => {
    const cookie = await sessionCookie();
    const form = new FormData();
    form.append("storeId", "test-store");
    form.append("productCode", "TEST001");
    form.append("file", makeFile(JPEG_HEAD, 9 * 1024 * 1024), "big.jpg");
    const req = new NextRequest("http://localhost/api/product-images", {
      method: "POST",
      headers: { cookie },
      body: form,
    });
    const res = await productImagesPost(req);
    expect(res.status).toBe(413);
  });

  it("ocr-tag rejects unsupported image with 415", async () => {
    const cookie = await sessionCookie();
    const form = new FormData();
    form.append("file", makeFile(BOGUS_HEAD, 1000), "bad.jpg");
    const req = new NextRequest("http://localhost/api/ocr-tag", {
      method: "POST",
      headers: { cookie },
      body: form,
    });
    const res = await ocrTagPost(req);
    expect(res.status).toBe(415);
  });

  it("ocr-tag rejects oversized file with 413", async () => {
    const cookie = await sessionCookie();
    const form = new FormData();
    form.append("file", makeFile(JPEG_HEAD, 11 * 1024 * 1024), "big.jpg");
    const req = new NextRequest("http://localhost/api/ocr-tag", {
      method: "POST",
      headers: { cookie },
      body: form,
    });
    const res = await ocrTagPost(req);
    expect(res.status).toBe(413);
  });

  it("migrate/ocr-text rejects too many files with 413", async () => {
    const cookie = await sessionCookie();
    const form = new FormData();
    for (let i = 0; i < 5; i++) {
      form.append("files", makeFile(JPEG_HEAD, 1000, `f${i}.jpg`));
    }
    const req = new NextRequest("http://localhost/api/migrate/ocr-text", {
      method: "POST",
      headers: { cookie },
      body: form,
    });
    const res = await migrateTextPost(req);
    expect(res.status).toBe(413);
  });

  it("migrate/ocr-text rejects aggregate size overflow with 413", async () => {
    const cookie = await sessionCookie();
    const form = new FormData();
    form.append("files", makeFile(JPEG_HEAD, 11 * 1024 * 1024, "a.jpg"));
    form.append("files", makeFile(JPEG_HEAD, 11 * 1024 * 1024, "b.jpg"));
    const req = new NextRequest("http://localhost/api/migrate/ocr-text", {
      method: "POST",
      headers: { cookie },
      body: form,
    });
    const res = await migrateTextPost(req);
    expect(res.status).toBe(413);
  });
});
