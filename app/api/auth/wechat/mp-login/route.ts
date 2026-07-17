import { NextRequest, NextResponse } from "next/server";
import { jsonErr } from "@/lib/api/json-error";
import { getWechatMpConfig } from "@/lib/auth/wechat-miniprogram";
import { performWechatMpLogin } from "@/lib/auth/wechat-mp-login-flow";
import { getPool } from "@/lib/db/pool";
import { setMerchantSessionCookie } from "@/lib/auth/merchant-session-cookie";

export async function POST(req: NextRequest) {
  const cfg = getWechatMpConfig();
  if (!cfg) return jsonErr("未配置 WECHAT_MP_APP_ID / WECHAT_MP_APP_SECRET", 503);

  let body: { code?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }
  const code = String(body.code ?? "").trim();
  if (!code) return jsonErr("缺少 wx.login 返回的 code");

  try {
    const pool = getPool();
    const { userId, requirePhoneBind } = await performWechatMpLogin(pool, cfg, code);
    const res = NextResponse.json({
      ok: true,
      user: { id: userId },
      requirePhoneBind,
    });
    await setMerchantSessionCookie(res, userId, req);
    return res;
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "小程序登录失败", 502);
  }
}
