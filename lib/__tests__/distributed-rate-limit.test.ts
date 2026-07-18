import { describe, expect, it, beforeEach } from "vitest";
import { MemoryRateLimiter } from "@/lib/platform/rate-limit/memory";
import { RedisRateLimiter, type RedisClient } from "@/lib/platform/rate-limit/redis";

function makeFakeRedis(): RedisClient & { store: Map<string, { count: number; expiresAt: number }> } {
  const store = new Map<string, { count: number; expiresAt: number }>();
  return {
    store,
    async eval(_script: string, keys: string[], args: string[]): Promise<number[]> {
      const key = keys[0];
      const limit = Number(args[0]);
      const window = Number(args[1]);
      const now = Date.now();
      let bucket = store.get(key);
      if (!bucket || bucket.expiresAt <= now) {
        bucket = { count: 1, expiresAt: now + window };
        store.set(key, bucket);
      } else {
        bucket.count += 1;
      }
      const ttl = Math.max(0, bucket.expiresAt - now);
      if (bucket.count > limit) return [0, 0, ttl];
      return [1, limit - bucket.count, 0];
    },
  };
}

describe("RateLimiter contract (Task 8)", () => {
  describe("MemoryRateLimiter", () => {
    let limiter: MemoryRateLimiter;
    beforeEach(() => { limiter = new MemoryRateLimiter(); });

    it("allows first request with remaining", async () => {
      const r = await limiter.consume("k", 5, 60_000);
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(4);
    });

    it("blocks after limit reached and reports retry", async () => {
      for (let i = 0; i < 5; i++) await limiter.consume("k", 5, 60_000);
      const r = await limiter.consume("k", 5, 60_000);
      expect(r.allowed).toBe(false);
      expect(r.remaining).toBe(0);
      expect(r.retryAfterMs).toBeGreaterThan(0);
    });

    it("separates namespaces", async () => {
      await limiter.consume("a", 1, 60_000);
      const r = await limiter.consume("b", 1, 60_000);
      expect(r.allowed).toBe(true);
    });

    it("handles concurrent consumption within limit", async () => {
      const results = await Promise.all([
        limiter.consume("k", 3, 60_000),
        limiter.consume("k", 3, 60_000),
        limiter.consume("k", 3, 60_000),
        limiter.consume("k", 3, 60_000),
      ]);
      const allowed = results.filter((r) => r.allowed).length;
      expect(allowed).toBe(3);
    });
  });

  describe("RedisRateLimiter (fake Redis)", () => {
    let redis: ReturnType<typeof makeFakeRedis>;
    let limiter: RedisRateLimiter;
    beforeEach(() => {
      redis = makeFakeRedis();
      limiter = new RedisRateLimiter(redis);
    });

    it("allows first request", async () => {
      const r = await limiter.consume("k", 5, 60_000);
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(4);
    });

    it("blocks after limit reached", async () => {
      for (let i = 0; i < 5; i++) await limiter.consume("k", 5, 60_000);
      const r = await limiter.consume("k", 5, 60_000);
      expect(r.allowed).toBe(false);
      expect(r.retryAfterMs).toBeGreaterThan(0);
    });

    it("separates namespaces", async () => {
      await limiter.consume("a", 1, 60_000);
      const r = await limiter.consume("b", 1, 60_000);
      expect(r.allowed).toBe(true);
    });

    it("handles concurrent consumption", async () => {
      const results = await Promise.all([
        limiter.consume("k", 3, 60_000),
        limiter.consume("k", 3, 60_000),
        limiter.consume("k", 3, 60_000),
        limiter.consume("k", 3, 60_000),
      ]);
      const allowed = results.filter((r) => r.allowed).length;
      expect(allowed).toBe(3);
    });
  });
});
