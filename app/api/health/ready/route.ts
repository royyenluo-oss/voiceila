import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";

/**
 * Readiness：检查关键依赖是否可用（P5.3）
 * 仅在依赖健康时返回 200，否则返回 503。
 * 不触发昂贵调用（如 AI provider ping）。
 */
export async function GET() {
  const checks: Record<string, string> = {};
  let allOk = true;

  // 数据库
  try {
    const pool = getPool();
    const started = Date.now();
    await pool.query("SELECT 1");
    checks.db = "up";
    checks.dbLatencyMs = String(Date.now() - started);
  } catch (e) {
    checks.db = "down";
    allOk = false;
  }

  // Redis（非生产环境可选）
  if (process.env.APP_DATA_ENV === "production") {
    try {
      const { getRedisClient } = await import("@/lib/platform/redis/client");
      const client = await getRedisClient();
      checks.redis = client ? "up" : "not_configured";
      if (!client) allOk = false;
    } catch {
      checks.redis = "down";
      allOk = false;
    }
  } else {
    checks.redis = "skipped";
  }

  return NextResponse.json(
    {
      ok: allOk,
      service: "voiceila",
      check: "readiness",
      checks,
      timestamp: new Date().toISOString(),
    },
    { status: allOk ? 200 : 503 }
  );
}
