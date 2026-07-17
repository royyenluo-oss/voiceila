import { NextRequest, NextResponse } from "next/server";
import { resolveCanonicalUserId } from "@/lib/auth/account-link";
import { exchangeWechatCode, getWechatOfficialConfig, getWechatOpenConfig } from "@/lib/auth/wechat-open";
import { resolvePublicUrl } from "@/lib/auth/public-origin";
import { resolveWechatUserId } from "@/lib/auth/wechat-user";
import { wechatStateComplete, wechatStateFail, wechatStatePoll } from "@/lib/auth/wechat-login-state";
import { getPool } from "@/lib/db/pool";
import { resolveOnboardingState, resolvePostLoginPath } from "@/lib/auth/onboarding";
import { STORE_COOKIE_KEY } from "@/lib/store-session";
import { ensureMerchantContextForLogin, incrementMerchantLogin } from "@/lib/merchant/ensure";
import { setMerchantSessionCookie } from "@/lib/auth/merchant-session-cookie";

/**
 * 微信回调：
 * - PC 扫码（qr）：返回 HTML + 关闭窗口脚本，主登录页 poll 完成跳转
 * - 微信内置浏览器（inapp）：设置 Cookie 后 302 到绑定手机或选店（勿用 req.url 避免 localhost）
 */
export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state")?.trim();
  if (!code || !state) {
    return closeTabHtml("授权参数缺失", false);
  }

  const existing = wechatStatePoll(state);
  const mode = existing?.mode ?? "qr";
  const cfg = mode === "inapp" ? getWechatOfficialConfig(req) : getWechatOpenConfig(req);
  if (!cfg) {
    return mode === "inapp"
      ? redirectAfterInappLogin(req, "", "微信登录未配置", false)
      : closeTabHtml("微信登录未配置", false);
  }

  if (existing?.status === "ok" && existing.userId) {
    if (mode === "inapp") {
      const res = await redirectAfterInappLogin(req, existing.userId);
      return await withLoginCookie(res, existing.userId, req);
    }
    return await withLoginCookie(closeTabHtml("登录成功，请关闭本窗口", true), existing.userId, req);
  }
  if (!existing) {
    const msg = "二维码已过期，请关闭本页后重新扫码";
    if (mode === "inapp") {
      return redirectAfterInappLogin(req, "", msg, false);
    }
    return closeTabHtml(msg, false);
  }
  if (existing.status === "error") {
    const msg = existing.message ?? "微信登录失败";
    if (mode === "inapp") {
      return redirectAfterInappLogin(req, "", msg, false);
    }
    return closeTabHtml(msg, false);
  }

  try {
    const wx = await exchangeWechatCode(cfg, code);
    const nickname = wx.nickname?.trim() || "微信用户";
    const pool = getPool();
    const { userId, isReturningMerchant } = await resolveWechatUserId(
      pool,
      wx.openid,
      nickname,
      wx.unionid
    );

    if (isReturningMerchant) {
      try {
        await ensureMerchantContextForLogin(pool, userId);
        await incrementMerchantLogin(pool, userId);
      } catch {
        /* tables may be missing in dev */
      }
    }

    wechatStateComplete(state, userId);
    if (mode === "inapp") {
      const res = await redirectAfterInappLogin(req, userId);
      return await withLoginCookie(res, userId, req);
    }
    return await withLoginCookie(closeTabHtml("登录成功，正在关闭窗口…", true), userId, req);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "微信登录失败";
    const again = wechatStatePoll(state);
    if (again?.status === "ok" && again.userId) {
      if (mode === "inapp") {
        const res = await redirectAfterInappLogin(req, again.userId);
        return await withLoginCookie(res, again.userId, req);
      }
      return await withLoginCookie(closeTabHtml("登录成功，请关闭本窗口", true), again.userId, req);
    }
    if (/code been used|invalid code|40029/i.test(msg)) {
      if (mode === "inapp") {
        return redirectAfterInappLogin(req, again?.userId ?? "", "", true);
      }
      return closeTabHtml("登录已完成，请关闭本窗口", true);
    }
    wechatStateFail(state, msg);
    if (mode === "inapp") {
      return redirectAfterInappLogin(req, "", msg, false);
    }
    return closeTabHtml(msg, false);
  }
}

async function withLoginCookie(res: NextResponse, userId: string, req: NextRequest) {
  if (userId) {
    await setMerchantSessionCookie(res, userId, req);
  }
  return res;
}

async function redirectAfterInappLogin(
  req: NextRequest,
  userId: string,
  message = "",
  ok = true
): Promise<NextResponse> {
  let path = "/login";
  if (userId && ok) {
    try {
      const pool = getPool();
      const canonicalId = await resolveCanonicalUserId(pool, userId);
      const state = await resolveOnboardingState(pool, canonicalId);
      const storeCookie = req.cookies.get(STORE_COOKIE_KEY)?.value?.trim();
      path = resolvePostLoginPath(state, Boolean(storeCookie));
    } catch {
      path = "/bind-phone";
    }
  }

  const url = resolvePublicUrl(req, path);
  if (message) {
    url.searchParams.set("wechat_error", encodeURIComponent(message));
  }
  return NextResponse.redirect(url);
}

function closeTabHtml(message: string, ok: boolean): NextResponse {
  const safe = escapeHtml(message);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>微信登录</title></head>
<body style="margin:0;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#f8fafc">
<div style="text-align:center;padding:24px">
<p style="font-size:17px;color:${ok ? "#059669" : "#dc2626"};margin:0 0 8px">${safe}</p>
<p style="font-size:13px;color:#6b7280;margin:0">本窗口将自动关闭，请回到登录页继续</p>
</div>
<script>
(function(){
  function closeWin(){ try { window.close(); } catch (e) {} }
  closeWin();
  setTimeout(closeWin, 150);
  setTimeout(closeWin, 500);
  setTimeout(closeWin, 1200);
})();
</script>
</body></html>`;
  return new NextResponse(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
