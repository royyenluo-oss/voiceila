import type { Pool } from "pg";
import { writeAuditLog } from "@/lib/platform/audit-log";

export type MerchantAuditFailureInput = {
  action: string;
  userId: string;
  storeId: string;
  message: string;
  orderNo?: string | null;
  orderId?: string | null;
  httpStatus?: number;
};

/** 商户关键操作失败审计（不含支付密钥/付款码等敏感字段） */
export async function logMerchantOperationFailure(
  pool: Pool,
  input: MerchantAuditFailureInput
): Promise<void> {
  const metadata: Record<string, unknown> = { storeId: input.storeId };
  if (input.orderNo) metadata.orderNo = input.orderNo;
  if (input.orderId) metadata.orderId = input.orderId;
  if (input.httpStatus != null) metadata.httpStatus = input.httpStatus;

  await writeAuditLog(pool, {
    category: "merchant",
    action: input.action,
    level: "error",
    message: input.message.slice(0, 2000),
    targetType: "user",
    targetId: input.userId,
    metadata,
  });
}

/** 不阻断 API 响应的 fire-and-forget 包装 */
export function logMerchantOperationFailureSafe(pool: Pool, input: MerchantAuditFailureInput): void {
  void logMerchantOperationFailure(pool, input).catch((e) => {
    console.error("[merchant-audit] write failed:", e instanceof Error ? e.message : e);
  });
}
