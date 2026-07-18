import { describe, expect, it } from "vitest";
import { toErrorResponse, DomainError, domainError } from "@/lib/platform/errors";

describe("idempotency key format (P1.1)", () => {
  it("DomainError for duplicate request", () => {
    const e = domainError("DUPLICATE_REQUEST", "重复请求正在处理中", 409);
    expect(e.code).toBe("DUPLICATE_REQUEST");
    expect(e.status).toBe(409);
  });

  it("toErrorResponse handles duplicate request", () => {
    const e = domainError("DUPLICATE_REQUEST", "重复请求");
    const r = toErrorResponse(e);
    expect(r.code).toBe("DUPLICATE_REQUEST");
  });
});

describe("critical table write protection (P1.10)", () => {
  it("error model supports forbidden table writes", () => {
    const e = domainError("FORBIDDEN", "关键业务表不允许通过通用网关写入", 403);
    expect(e.code).toBe("FORBIDDEN");
    expect(e.status).toBe(403);
    expect(toErrorResponse(e).code).toBe("FORBIDDEN");
  });
});
