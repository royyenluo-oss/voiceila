import { describe, expect, it, beforeEach } from "vitest";
import { MemoryRateLimiter } from "@/lib/platform/rate-limit/memory";

describe("RateLimiter contract", () => {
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

  // PgRateLimiter 需要真实数据库连接，在集成测试中覆盖
});
