import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/auth/phone-login/route";
import { storeSmsCode } from "@/lib/auth/sms-memory";

describe("POST /api/auth/phone-login", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_ENABLE_MAGIC_LOGIN = "1";
    process.env.VOICEILA_MAGIC_PHONE = "13800138000";
    process.env.VOICEILA_MAGIC_CODE = "888888";
  });

  it("magic login creates session response", async () => {
    const req = new NextRequest("http://localhost/api/auth/phone-login", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({ phone: "13800138000", code: "888888" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.user?.phone).toBe("13800138000");
    expect(res.headers.get("set-cookie")).toMatch(/voiceila_user_id=/);
  });

  it("rejects invalid code", async () => {
    storeSmsCode("13800138099", "123456");
    const req = new NextRequest("http://localhost/api/auth/phone-login", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({ phone: "13800138099", code: "000000" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
