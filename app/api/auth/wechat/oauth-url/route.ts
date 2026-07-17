import { NextRequest, NextResponse } from "next/server";
import {
  buildOAuth2AuthorizeUrl,
  getWechatOfficialConfig,
  newWechatLoginState,
} from "@/lib/auth/wechat-open";
import { wechatStateCreate } from "@/lib/auth/wechat-login-state";

/** 微信内置浏览器：公众号网页 OAuth 授权链接（非 PC 扫码） */
export async function GET(req: NextRequest) {
  const cfg = getWechatOfficialConfig(req);
  if (!cfg) {
    return NextResponse.json(
      {
        ok: false,
        error: "未配置 WX_OFFICIAL_APPID / WX_OFFICIAL_SECRET（公众号服务号）",
      },
      { status: 500 }
    );
  }
  const state = newWechatLoginState();
  wechatStateCreate(state, "inapp");
  const oauthUrl = buildOAuth2AuthorizeUrl(cfg.appId, cfg.redirectUri, state);
  return NextResponse.json({
    ok: true,
    state,
    oauthUrl,
    redirectUri: cfg.redirectUri,
  });
}
