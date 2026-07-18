import type { RedisClient } from "@/lib/platform/rate-limit/redis";

let client: RedisClient | null = null;
let connecting: Promise<RedisClient | null> | null = null;

/**
 * 获取 Redis 客户端单例。
 * 生产环境需要 REDIS_URL；本地/测试返回 null（使用内存适配器）。
 */
export async function getRedisClient(): Promise<RedisClient | null> {
  if (client) return client;
  if (connecting) return connecting;

  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;

  connecting = (async () => {
    try {
      const mod = await import("redis");
      const c = mod.createClient({ url });
      await c.connect();
      const wrapped: RedisClient = {
        eval: async (script: string, keys: string[], args: string[]) => {
          const result = await c.eval(script, { keys, arguments: args });
          if (Array.isArray(result)) {
            return result.map((v: unknown) => Number(v));
          }
          return [Number(result)];
        },
      };
      client = wrapped;
      return wrapped;
    } catch {
      return null;
    } finally {
      connecting = null;
    }
  })();

  return connecting;
}
