import type { RateLimiter, RateLimitResult } from "./types";

/** Lua 脚本：原子 INCR + 首次设置 PEXPIRE，返回 [allowed, remaining, ttl] */
const LUA_SCRIPT = `local key = KEYS[1]
local limit = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local count = redis.call('INCR', key)
if count == 1 then
  redis.call('PEXPIRE', key, window)
end
local ttl = redis.call('PTTL', key)
if count > limit then
  return {0, 0, ttl}
else
  return {1, limit - count, 0}
end
`;

/** Redis 客户端最小接口（兼容 node-redis 和 ioredis） */
export type RedisClient = {
  eval(script: string, keys: string[], args: string[]): Promise<number[]>;
};

/**
 * Redis 原子限流器：使用 Lua 脚本保证多实例一致性。
 */
export class RedisRateLimiter implements RateLimiter {
  constructor(private client: RedisClient) {}

  async consume(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
    const result = await this.client.eval(LUA_SCRIPT, [key], [String(limit), String(windowMs)]);
    return {
      allowed: result[0] === 1,
      remaining: result[1],
      retryAfterMs: result[2],
    };
  }
}
