import { NextRequest, NextResponse } from "next/server";
import { wechatStatePoll } from "@/lib/auth/wechat-login-state";

export async function GET(req: NextRequest) {
  const state = req.nextUrl.searchParams.get("state")?.trim();
  if (!state) {
    return NextResponse.json({ ok: false, error: "缺少 state" }, { status: 400 });
  }
  const entry = wechatStatePoll(state);
  if (!entry) {
    return NextResponse.json({ ok: true, status: "expired" });
  }
  if (entry.status === "ok" && entry.userId) {
    return NextResponse.json({ ok: true, status: "ok", userId: entry.userId });
  }
  if (entry.status === "error") {
    return NextResponse.json({ ok: true, status: "error", message: entry.message ?? "登录失败" });
  }
  return NextResponse.json({ ok: true, status: "pending" });
}
