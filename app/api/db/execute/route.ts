import { NextRequest, NextResponse } from "next/server";
import { executeDbRequest } from "@/lib/app-db/server-execute";
import type { DbRequest } from "@/lib/app-db/types";
import { enforceTenantScope } from "@/lib/app-db/tenant-scope";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ data: null, error: { message: "Unauthorized" } }, { status: 401 });
  }

  let body: DbRequest;
  try {
    body = (await req.json()) as DbRequest;
  } catch {
    return NextResponse.json({ data: null, error: { message: "Invalid JSON" } }, { status: 400 });
  }

  try {
    const pool = getPool();
    const scoped = await enforceTenantScope(pool, userId, body);
    const out = await executeDbRequest(pool, scoped);
    return NextResponse.json(out);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("无权") || msg.includes("不允许") || msg.includes("未配置")) {
      return NextResponse.json({ data: null, error: { message: msg } }, { status: 403 });
    }
    if (msg.includes("Missing database URL") || msg.includes("Missing database")) {
      return NextResponse.json({ data: null, error: { message: msg } }, { status: 503 });
    }
    return NextResponse.json({ data: null, error: { message: msg } }, { status: 500 });
  }
}
