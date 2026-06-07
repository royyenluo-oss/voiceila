import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";

export async function GET() {
  try {
    const pool = getPool();
    const started = Date.now();
    await pool.query("SELECT 1");
    return NextResponse.json({
      ok: true,
      service: "voiceila",
      db: "up",
      dbLatencyMs: Date.now() - started,
      timestamp: new Date().toISOString(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      {
        ok: false,
        service: "voiceila",
        db: "down",
        error: msg.includes("Missing database") ? "database_not_configured" : msg,
        timestamp: new Date().toISOString(),
      },
      { status: 503 }
    );
  }
}
