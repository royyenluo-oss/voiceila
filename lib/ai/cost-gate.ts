import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { RateLimiter } from "@/lib/platform/rate-limit/types";
import { PgRateLimiter } from "@/lib/platform/rate-limit/pg";

let limiter: RateLimiter | null = null;

/** 获取限流器：生产/测试均使用 PostgreSQL，无外部依赖 */
function getLimiter(): RateLimiter {
  if (!limiter) {
    limiter = new PgRateLimiter();
  }
  return limiter;
}

function buildKey(scope: string, id: string, service: string): string {
  const env = process.env.APP_DATA_ENV ?? "local";
  return `v1:${env}:paid:${scope}:${id}:${service}`;
}

function getClientIp(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (fwd) return fwd;
  return req.headers.get("x-real-ip")?.trim() ?? "unknown";
}

/**
 * 付费服务限流门禁：用户/分钟 + IP/分钟。
 * 返回 null 表示通过；返回 NextResponse 表示被拒绝。
 * 限流计数器存储在 PostgreSQL rate_limit_counters 表。
 */
export async function enforcePaidServiceGate(opts: {
  req: NextRequest;
  userId: string;
  merchantId?: string | null;
  service: string;
}): Promise<NextResponse | null> {
  const limiter = getLimiter();

  const ip = getClientIp(opts.req);

  // 用户级限流：30 次/分钟
  const userKey = buildKey("user", opts.userId, opts.service);
  const userResult = await limiter.consume(userKey, 30, 60_000);
  if (!userResult.allowed) {
    return NextResponse.json(
      { ok: false, error: "请求过于频繁，请稍后再试" },
      { status: 429, headers: { "Retry-After": String(Math.ceil(userResult.retryAfterMs / 1000)) } }
    );
  }

  // IP 级限流：60 次/分钟（防滥用）
  const ipKey = buildKey("ip", ip, opts.service);
  const ipResult = await limiter.consume(ipKey, 60, 60_000);
  if (!ipResult.allowed) {
    return NextResponse.json(
      { ok: false, error: "请求过于频繁，请稍后再试" },
      { status: 429, headers: { "Retry-After": String(Math.ceil(ipResult.retryAfterMs / 1000)) } }
    );
  }

  return null;
}

/** 测试用：重置限流器单例 */
export function _resetCostGateForTest(): void {
  limiter = null;
}
