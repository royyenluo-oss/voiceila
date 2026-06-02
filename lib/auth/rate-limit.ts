type Bucket = { count: number; resetAt: number };

const g = globalThis as unknown as { __voiceilaRateLimit?: Map<string, Bucket> };

function map(): Map<string, Bucket> {
  if (!g.__voiceilaRateLimit) g.__voiceilaRateLimit = new Map();
  return g.__voiceilaRateLimit;
}

export function consumeRateLimit(
  key: string,
  max: number,
  windowMs: number
): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const buckets = map();
  let b = buckets.get(key);
  if (!b || now >= b.resetAt) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(key, b);
  }
  if (b.count >= max) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
  }
  b.count += 1;
  return { ok: true };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  return "unknown";
}
