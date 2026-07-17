import { NextRequest, NextResponse } from "next/server";
import { getWechatMpConfig } from "@/lib/auth/wechat-miniprogram";
import { performWechatMpLogin } from "@/lib/auth/wechat-mp-login-flow";
import { resolveOnboardingState, resolvePostLoginPath } from "@/lib/auth/onboarding";
import { resolvePublicUrl } from "@/lib/auth/public-origin";
import { getPool } from "@/lib/db/pool";
import { setMerchantSessionCookie } from "@/lib/auth/merchant-session-cookie";

/**
 * 小程序 WebView 登录桥：在 web-view 上下文写入 Cookie 后重定向。
 * 原生 wx.request 设置的 Cookie 与 web-view 不互通，须走此 GET 桥接。
 */
export async function GET(req: NextRequest) {
  const cfg = getWechatMpConfig();
  if (!cfg) {
    return NextResponse.redirect(
      resolvePublicUrl(req, `/login?wechat_error=${encodeURIComponent("未配置小程序登录")}`)
    );
  }

  const code = req.nextUrl.searchParams.get("code")?.trim();
  if (!code) {
    return NextResponse.redirect(
      resolvePublicUrl(req, `/login?wechat_error=${encodeURIComponent("缺少登录 code")}`)
    );
  }

  try {
    const pool = getPool();
    const { userId, requirePhoneBind } = await performWechatMpLogin(pool, cfg, code);

    let path = "/store-select";
    if (requirePhoneBind) {
      path = "/bind-phone";
    } else {
      const state = await resolveOnboardingState(pool, userId);
      path = resolvePostLoginPath(state, false);
    }

    const res = NextResponse.redirect(resolvePublicUrl(req, path));
    await setMerchantSessionCookie(res, userId, req);
    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "小程序登录失败";
    return NextResponse.redirect(
      resolvePublicUrl(req, `/login?wechat_error=${encodeURIComponent(msg)}`)
    );
  }
}
