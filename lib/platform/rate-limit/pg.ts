import type { RateLimiter, RateLimitResult } from "./types";
import { getPool } from "@/lib/db/pool";

/**
 * PostgreSQL 限流器：使用 INSERT ON CONFLICT + 原子 UPDATE + RETURNING 保证多实例一致性。
 * 替代 Redis，单条 SQL 完成计数和窗口重置，无外部依赖。
 */
export class PgRateLimiter implements RateLimiter {
  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const pool = getPool();
    const now = Date.now();
    const resetAt = now + windowMs;

    const result = await pool.query<{ count: number; reset_at: string }>(
      `INSERT INTO rate_limit_counters ("key", "count", reset_at)
       VALUES ($1, 1, $3)
       ON CONFLICT ("key") DO UPDATE
       SET "count" = CASE
             WHEN rate_limit_counters.reset_at <= $2 THEN 1
             ELSE rate_limit_counters."count" + 1
           END,
           reset_at = CASE
             WHEN rate_limit_counters.reset_at <= $2 THEN $3
             ELSE rate_limit_counters.reset_at
           END
       RETURNING "count", reset_at`,
      [key, now, resetAt]
    );

    const { count, reset_at } = result.rows[0];
    const actualReset = Number(reset_at);
    const allowed = count <= limit;

    return {
      allowed,
      remaining: allowed ? limit - count : 0,
      retryAfterMs: allowed ? 0 : Math.max(0, actualReset - now),
    };
  }
}
