import { NextResponse } from "next/server";

/** Liveness：进程存活即返回 200，不检查依赖（P5.3） */
export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "voiceila",
    check: "liveness",
    timestamp: new Date().toISOString(),
  });
}
