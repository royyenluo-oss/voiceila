import type { RateLimiter, RateLimitResult } from "./types";

interface Bucket {
  count: number;
  expiresAt: number;
}

/**
 * 进程内内存限流器：仅用于本地/测试环境。
 * 生产环境必须使用 RedisRateLimiter 保证多实例一致性。
 */
export class MemoryRateLimiter implements RateLimiter {
  private buckets = new Map<string, Bucket>();

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const now = Date.now();
    const bucket = this.buckets.get(key);

    if (!bucket || bucket.expiresAt <= now) {
      const newBucket: Bucket = { count: 1, expiresAt: now + windowMs };
      this.buckets.set(key, newBucket);
      return { allowed: true, remaining: limit - 1, retryAfterMs: 0 };
    }

    bucket.count += 1;
    if (bucket.count > limit) {
      return { allowed: false, remaining: 0, retryAfterMs: bucket.expiresAt - now };
    }
    return { allowed: true, remaining: limit - bucket.count, retryAfterMs: 0 };
  }

  /** 测试用：清理所有 bucket */
  reset(): void {
    this.buckets.clear();
  }
}
