import { NextRequest, NextResponse } from "next/server";
import { jsonErr } from "@/lib/api/json-error";
import { wechatStatePoll } from "@/lib/auth/wechat-login-state";
import { MERCHANT_COOKIE_MAX_AGE, touchMerchantActivity } from "@/lib/auth/session-activity";

/** 扫码登录页轮询成功后，在主窗口写入与回调页一致的登录 Cookie */
export async function POST(req: NextRequest) {
  let body: { state?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const state = String(body.state ?? "").trim();
  if (!state) return jsonErr("缺少 state");

  const entry = wechatStatePoll(state);
  if (!entry || entry.status !== "ok" || !entry.userId) {
    return jsonErr("登录状态无效或已过期", 400);
  }

  const res = NextResponse.json({ ok: true, userId: entry.userId });
  res.cookies.set("voiceila_user_id", entry.userId, {
    path: "/",
    maxAge: MERCHANT_COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "lax",
  });
  touchMerchantActivity(res);
  return res;
}
