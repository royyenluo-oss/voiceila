/**
 * 统一业务命令错误模型（Phase 1 Task P1.2）
 * 错误响应使用稳定错误码，不包含 SQL、堆栈、文件路径、供应商密钥或原始响应。
 */
export type ErrorCode =
  | "AUTH_REQUIRED"
  | "FORBIDDEN"
  | "TENANT_MISMATCH"
  | "VALIDATION_FAILED"
  | "VERSION_CONFLICT"
  | "INSUFFICIENT_STOCK"
  | "INSUFFICIENT_BALANCE"
  | "INSUFFICIENT_POINTS"
  | "DEPENDENCY_TIMEOUT"
  | "DEPENDENCY_UNAVAILABLE"
  | "RATE_LIMITED"
  | "QUOTA_EXCEEDED"
  | "JOB_ACCEPTED"
  | "JOB_FAILED"
  | "DUPLICATE_REQUEST";

export class DomainError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    public readonly status: number = 400
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export function domainError(code: ErrorCode, message: string, status = 400): DomainError {
  return new DomainError(code, message, status);
}

/** 将未知错误转换为安全的 JSON 响应体（不泄漏内部信息） */
export function toErrorResponse(e: unknown): { code: string; message: string } {
  if (e instanceof DomainError) {
    return { code: e.code, message: e.message };
  }
  if (e instanceof Error) {
    if (/DEADLINE_EXPIRED|timeout|aborted/i.test(e.message)) {
      return { code: "DEPENDENCY_TIMEOUT", message: "请求超时" };
    }
    // 脱敏：移除 URL、路径、凭据
    const safe = e.message
      .replace(/https?:\/\/[^\s"']+/g, "[URL]")
      .replace(/[sS]k-[a-zA-Z0-9]{10,}/g, "[API_KEY]")
      .replace(/Bearer\s+[^\s"']+/g, "Bearer [REDACTED]")
      .slice(0, 200);
    return { code: "VALIDATION_FAILED", message: safe };
  }
  return { code: "VALIDATION_FAILED", message: "请求处理失败" };
}

/** 生成请求/Trace ID（用于日志关联） */
export function generateRequestId(): string {
  return `req_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
