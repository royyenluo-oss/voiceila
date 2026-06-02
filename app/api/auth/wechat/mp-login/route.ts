import { NextRequest, NextResponse } from "next/server";
import { jsonErr } from "@/lib/api/json-error";
import { getWechatMpConfig, code2Session } from "@/lib/auth/wechat-miniprogram";
import { resolveWechatUserId } from "@/lib/auth/wechat-user";
import { getPool } from "@/lib/db/pool";
import { ensureDefaultStore, ensureMerchantForUser, incrementMerchantLogin } from "@/lib/merchant/ensure";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";

import { sessionCookieOptions } from "@/lib/auth/cookie-options";
import { MERCHANT_COOKIE_MAX_AGE, touchMerchantActivity } from "@/lib/auth/session-activity";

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
    const wx = await code2Session(cfg, code);
    const pool = getPool();
    const { userId, isReturningMerchant } = await resolveWechatUserId(pool, wx.openid, "小程序用户");

    if (isReturningMerchant) {
      try {
        await ensureMerchantForUser(pool, userId);
        await ensureDefaultStore(pool, userId);
        await incrementMerchantLogin(pool, userId);
      } catch {
        /* ignore */
      }
    }

    const boundPhone = await getBoundPhoneForUser(pool, userId);
    const res = NextResponse.json({
      ok: true,
      user: { id: userId },
      requirePhoneBind: !boundPhone,
    });
    res.cookies.set("voiceila_user_id", userId, {
      ...sessionCookieOptions(req),
      maxAge: MERCHANT_COOKIE_MAX_AGE,
    });
    touchMerchantActivity(res, req);
    return res;
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "小程序登录失败", 502);
  }
}
