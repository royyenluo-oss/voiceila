import { NextRequest, NextResponse } from "next/server";
import { exchangeWechatCode, getWechatOpenConfig } from "@/lib/auth/wechat-open";
import { resolveWechatUserId } from "@/lib/auth/wechat-user";
import { wechatStateComplete, wechatStateFail, wechatStatePoll } from "@/lib/auth/wechat-login-state";
import { getPool } from "@/lib/db/pool";
import { ensureDefaultStore, ensureMerchantForUser, incrementMerchantLogin } from "@/lib/merchant/ensure";
import { MERCHANT_COOKIE_MAX_AGE, touchMerchantActivity } from "@/lib/auth/session-activity";

/**
 * 微信回调：只返回 HTML + 关闭窗口脚本，不做任何 302 跳转（避免 0.0.0.0/localhost）。
 * 主登录页通过 Cookie + /api/auth/wechat/poll 完成跳转。
 */
export async function GET(req: NextRequest) {
  const cfg = getWechatOpenConfig(req);
  if (!cfg) {
    return closeTabHtml("微信登录未配置", false);
  }

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state")?.trim();
  if (!code || !state) {
    return closeTabHtml("授权参数缺失", false);
  }

  const existing = wechatStatePoll(state);
  if (existing?.status === "ok" && existing.userId) {
    return withLoginCookie(closeTabHtml("登录成功，请关闭本窗口", true), existing.userId, req);
  }
  if (!existing) {
    return closeTabHtml("二维码已过期，请关闭本页后重新扫码", false);
  }
  if (existing.status === "error") {
    return closeTabHtml(existing.message ?? "微信登录失败", false);
  }

  try {
    const wx = await exchangeWechatCode(cfg, code);
    const nickname = wx.nickname?.trim() || "微信用户";
    const pool = getPool();
    const { userId, isReturningMerchant } = await resolveWechatUserId(pool, wx.openid, nickname);

    if (isReturningMerchant) {
      try {
        await ensureMerchantForUser(pool, userId);
        await ensureDefaultStore(pool, userId);
        await incrementMerchantLogin(pool, userId);
      } catch {
        /* tables may be missing in dev */
      }
    }

    wechatStateComplete(state, userId);
    return withLoginCookie(closeTabHtml("登录成功，正在关闭窗口…", true), userId, req);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "微信登录失败";
    const again = wechatStatePoll(state);
    if (again?.status === "ok" && again.userId) {
      return withLoginCookie(closeTabHtml("登录成功，请关闭本窗口", true), again.userId, req);
    }
    if (/code been used|invalid code|40029/i.test(msg)) {
      return closeTabHtml("登录已完成，请关闭本窗口", true);
    }
    wechatStateFail(state, msg);
    return closeTabHtml(msg, false);
  }
}

function withLoginCookie(res: NextResponse, userId: string, req: NextRequest) {
  const https =
    req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https" ||
    req.nextUrl.protocol === "https:";
  res.cookies.set("voiceila_user_id", userId, {
    path: "/",
    maxAge: MERCHANT_COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "lax",
    secure: https,
  });
  touchMerchantActivity(res);
  return res;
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
