import { describe, expect, it, vi, beforeEach } from "vitest";
import { logMerchantOperationFailure } from "@/lib/platform/merchant-audit";
import * as auditLog from "@/lib/platform/audit-log";

describe("logMerchantOperationFailure", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("writes merchant error with minimal metadata", async () => {
    const spy = vi.spyOn(auditLog, "writeAuditLog").mockResolvedValue(undefined);
    const pool = {} as never;

    await logMerchantOperationFailure(pool, {
      action: "sales_checkout_fail",
      userId: "11111111-1111-4111-8111-111111111111",
      storeId: "aaaaaaaa-0001-4001-8001-000000000001",
      orderNo: "T123",
      message: "库存不足",
      httpStatus: 400,
    });

    expect(spy).toHaveBeenCalledOnce();
    const entry = spy.mock.calls[0]?.[1];
    expect(entry?.category).toBe("merchant");
    expect(entry?.level).toBe("error");
    expect(entry?.metadata).toEqual({
      storeId: "aaaaaaaa-0001-4001-8001-000000000001",
      orderNo: "T123",
      httpStatus: 400,
    });
    expect(JSON.stringify(entry?.metadata)).not.toMatch(/authCode|api_key|password/i);
  });
});
