import { describe, expect, it } from "vitest";
import { DomainError, domainError, toErrorResponse, generateRequestId, type ErrorCode } from "@/lib/platform/errors";

describe("unified error model (P1.2)", () => {
  it("creates DomainError with code and status", () => {
    const e = domainError("INSUFFICIENT_STOCK", "库存不足", 422);
    expect(e.code).toBe("INSUFFICIENT_STOCK");
    expect(e.message).toBe("库存不足");
    expect(e.status).toBe(422);
    expect(e).toBeInstanceOf(DomainError);
  });

  it("toErrorResponse preserves DomainError code", () => {
    const e = domainError("VERSION_CONFLICT", "版本冲突");
    const r = toErrorResponse(e);
    expect(r.code).toBe("VERSION_CONFLICT");
    expect(r.message).toBe("版本冲突");
  });

  it("toErrorResponse redacts URLs and API keys", () => {
    const e = new Error("调用 https://api.example.com 失败 sk-abc123def456");
    const r = toErrorResponse(e);
    expect(r.message).not.toContain("api.example.com");
    expect(r.message).not.toContain("sk-abc123def456");
    expect(r.message).toContain("[URL]");
    expect(r.message).toContain("[API_KEY]");
  });

  it("toErrorResponse maps timeout to DEPENDENCY_TIMEOUT", () => {
    const e = new Error("Request aborted due to timeout");
    const r = toErrorResponse(e);
    expect(r.code).toBe("DEPENDENCY_TIMEOUT");
  });

  it("toErrorResponse truncates long messages", () => {
    const e = new Error("x".repeat(500));
    const r = toErrorResponse(e);
    expect(r.message.length).toBeLessThanOrEqual(200);
  });

  it("generateRequestId produces unique IDs", () => {
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i++) ids.add(generateRequestId());
    expect(ids.size).toBe(1000);
  });

  it("all documented error codes are valid", () => {
    const codes: ErrorCode[] = [
      "AUTH_REQUIRED", "FORBIDDEN", "TENANT_MISMATCH",
      "VALIDATION_FAILED", "VERSION_CONFLICT",
      "INSUFFICIENT_STOCK", "INSUFFICIENT_BALANCE", "INSUFFICIENT_POINTS",
      "DEPENDENCY_TIMEOUT", "DEPENDENCY_UNAVAILABLE",
      "RATE_LIMITED", "QUOTA_EXCEEDED",
      "JOB_ACCEPTED", "JOB_FAILED", "DUPLICATE_REQUEST",
    ];
    for (const c of codes) {
      const e = domainError(c, "test");
      expect(e.code).toBe(c);
    }
  });
});
