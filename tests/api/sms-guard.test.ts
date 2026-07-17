import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/auth/send-code/route";
import { canSendSms } from "@/lib/auth/sms-memory";

describe("sms-guard", () => {
  it("A-07: blocks disallowed host", async () => {
    const req = new NextRequest("http://evil.example/api/auth/send-code", {
      method: "POST",
      headers: { host: "evil.example", "content-type": "application/json" },
      body: JSON.stringify({ phone: "13800138000" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it("A-07: rate limits rapid send", async () => {
    const phone = "13800138111";
    canSendSms(phone);
    const req = new NextRequest("http://localhost:3000/api/auth/send-code", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },
      body: JSON.stringify({ phone }),
    });
    const res = await POST(req);
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.message).toMatch(/秒/);
  });
});
