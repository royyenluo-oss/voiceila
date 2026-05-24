import { NextRequest, NextResponse } from "next/server";
import { executeDbRequest } from "@/lib/app-db/server-execute";
import type { DbRequest } from "@/lib/app-db/types";
import { getPool } from "@/lib/db/pool";

function hasDbSession(req: NextRequest) {
  if (req.cookies.get("admin_demo_session")?.value === "1") return true;
  const u = req.cookies.get("voiceila_user_id")?.value ?? "";
  return /^[0-9a-f-]{36}$/i.test(u);
}

export async function POST(req: NextRequest) {
  if (!hasDbSession(req)) {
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
    const out = await executeDbRequest(pool, body);
    return NextResponse.json(out);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("Missing database URL") || msg.includes("Missing database")) {
      return NextResponse.json({ data: null, error: { message: msg } }, { status: 503 });
    }
    return NextResponse.json({ data: null, error: { message: msg } }, { status: 500 });
  }
}
