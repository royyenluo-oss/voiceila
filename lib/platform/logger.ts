/**
 * Phase 5 Task P5.1: 结构化脱敏日志
 * 统一 request ID、trace ID 和敏感字段脱敏。
 */
export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogEntry = {
  timestamp: string;
  level: LogLevel;
  message: string;
  requestId?: string;
  traceId?: string;
  [key: string]: unknown;
};

const SENSITIVE_KEYS = new Set([
  "password", "secret", "token", "cookie", "authorization",
  "apiKey", "api_key", "sessionId", "session_id",
  "idNumber", "id_number", "phone",
  "accessToken", "access_token", "refreshToken", "refresh_token",
]);

function redactValue(value: unknown): unknown {
  if (typeof value === "string") {
    // 脱敏 API key 和 token
    return value
      .replace(/[sS]k-[a-zA-Z0-9]{10,}/g, "[API_KEY]")
      .replace(/Bearer\s+[^\s"']+/g, "Bearer [REDACTED]");
  }
  if (Array.isArray(value)) return value.map(redactValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactValue(v);
      }
    }
    return out;
  }
  return value;
}

export function structuredLog(level: LogLevel, message: string, meta?: Record<string, unknown>): LogEntry {
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...meta,
  };
  const redacted = redactValue(entry) as LogEntry;
  const json = JSON.stringify(redacted);
  if (level === "error") console.error(json);
  else if (level === "warn") console.warn(json);
  else console.log(json);
  return redacted;
}

export function logInfo(message: string, meta?: Record<string, unknown>): LogEntry {
  return structuredLog("info", message, meta);
}

export function logError(message: string, meta?: Record<string, unknown>): LogEntry {
  return structuredLog("error", message, meta);
}

export function logWarn(message: string, meta?: Record<string, unknown>): LogEntry {
  return structuredLog("warn", message, meta);
}
