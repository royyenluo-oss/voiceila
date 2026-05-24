import { NextRequest, NextResponse } from "next/server";
import {
  buildQrConnectUrl,
  getWechatOpenConfig,
  newWechatLoginState,
} from "@/lib/auth/wechat-open";
import { wechatStateCreate } from "@/lib/auth/wechat-login-state";

export async function GET(req: NextRequest) {
  const cfg = getWechatOpenConfig(req);
  if (!cfg) {
    return NextResponse.json(
      { ok: false, error: "未配置 WECHAT_OPEN_APP_ID / WECHAT_OPEN_APP_SECRET" },
      { status: 500 }
    );
  }
  const state = newWechatLoginState();
  wechatStateCreate(state);
  const qrUrl = buildQrConnectUrl(cfg.appId, cfg.redirectUri, state);
  return NextResponse.json({
    ok: true,
    state,
    qrUrl,
    redirectUri: cfg.redirectUri,
  });
}
