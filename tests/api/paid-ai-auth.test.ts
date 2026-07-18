import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Phase 0 Task 1: 付费 AI 路由必须在解析 provider/数据库之前拒绝未登录请求。
 *
 * 旧代码用 `if (!isLoggedIn(req))` 检查，但 `isLoggedIn` 返回 Promise<boolean>，
 * `!Promise` 永远为 false，鉴权被绕过。修复后必须 `await getSessionUserId(req)`。
 */
vi.mock("@/lib/db/pool", () => ({
  getPool: () => {
    throw new Error("provider resolution must not run");
  },
}));

import { POST as ocrTagPost } from "@/app/api/ocr-tag/route";
import { POST as ocrParsePost } from "@/app/api/ocr-tag/parse/route";
import { POST as migrateTextPost } from "@/app/api/migrate/ocr-text/route";
import { POST as migrateParsePost } from "@/app/api/migrate/ocr-parse/route";

function jsonReq(url: string, body: unknown): NextRequest {
  return new NextRequest(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function formReq(url: string, file: Blob, fieldName: string): NextRequest {
  const form = new FormData();
  form.append(fieldName, file, "test.png");
  return new NextRequest(url, { method: "POST", body: form });
}

const PNG_MAGIC = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe("paid AI route authentication (Task 1)", () => {
  it("ocr-tag returns 401 without session cookie", async () => {
    const blob = new Blob([PNG_MAGIC], { type: "image/png" });
    const req = formReq("http://localhost/api/ocr-tag", blob, "file");
    const res = await ocrTagPost(req);
    expect(res.status).toBe(401);
  });

  it("ocr-tag/parse returns 401 without session cookie", async () => {
    const req = jsonReq("http://localhost/api/ocr-tag/parse", { text: "测试文本" });
    const res = await ocrParsePost(req);
    expect(res.status).toBe(401);
  });

  it("migrate/ocr-text returns 401 without session cookie", async () => {
    const blob = new Blob([PNG_MAGIC], { type: "image/png" });
    const req = formReq("http://localhost/api/migrate/ocr-text", blob, "files");
    const res = await migrateTextPost(req);
    expect(res.status).toBe(401);
  });

  it("migrate/ocr-parse returns 401 without session cookie", async () => {
    const req = jsonReq("http://localhost/api/migrate/ocr-parse", {
      text: "测试文本",
      dataKind: "inventory",
    });
    const res = await migrateParsePost(req);
    expect(res.status).toBe(401);
  });
});
