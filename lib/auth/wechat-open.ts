import { randomBytes } from "crypto";
import {
  DEFAULT_CALLBACK_PATH,
  isWechatLocalCallbackHost,
  normalizeRedirectUri,
  unwrapRedirectUriInput,
  wechatCallbackDomain,
} from "@/lib/auth/wechat-redirect";

export type WechatOpenConfig = {
  appId: string;
  appSecret: string;
  redirectUri: string;
};

export {
  buildOAuth2AuthorizeUrl,
  buildQrConnectUrl,
  encodeRedirectUriForWxLogin,
  isWechatLocalCallbackHost,
  normalizeRedirectUri,
  unwrapRedirectUriInput,
  wechatCallbackDomain,
} from "@/lib/auth/wechat-redirect";

type RedirectRequest = {
  headers: { get(name: string): string | null };
  nextUrl?: { protocol: string };
};

export function resolveWechatRedirectUri(request?: RedirectRequest): string {
  const fromEnv = process.env.WECHAT_OPEN_REDIRECT_URI?.trim();
  if (fromEnv && fromEnv.toLowerCase() !== "auto") {
    return normalizeRedirectUri(unwrapRedirectUriInput(fromEnv));
  }

  if (request) {
    const host =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host")?.trim();
    if (host) {
      const proto =
        request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
        (request.nextUrl?.protocol === "https:" ? "https" : "http");
      return normalizeRedirectUri(`${proto}://${host}${DEFAULT_CALLBACK_PATH}`);
    }
  }

  return normalizeRedirectUri(`http://localhost:3000${DEFAULT_CALLBACK_PATH}`);
}

export function getWechatOpenConfig(request?: RedirectRequest): WechatOpenConfig | null {
  const appId = process.env.WECHAT_OPEN_APP_ID?.trim();
  const appSecret = process.env.WECHAT_OPEN_APP_SECRET?.trim();
  if (!appId || !appSecret) return null;
  return { appId, appSecret, redirectUri: resolveWechatRedirectUri(request) };
}

/** 微信内置浏览器 H5：公众号服务号网页授权（WX_OFFICIAL_*） */
export function getWechatOfficialConfig(request?: RedirectRequest): WechatOpenConfig | null {
  const appId = process.env.WX_OFFICIAL_APPID?.trim();
  const appSecret = process.env.WX_OFFICIAL_SECRET?.trim();
  if (!appId || !appSecret) return null;
  return { appId, appSecret, redirectUri: resolveWechatRedirectUri(request) };
}

/** @deprecated 使用 getWechatOfficialConfig */
export function getWechatOauthConfig(request?: RedirectRequest): WechatOpenConfig | null {
  return getWechatOfficialConfig(request);
}

export function newWechatLoginState(): string {
  return randomBytes(16).toString("hex");
}

export async function exchangeWechatCode(
  cfg: WechatOpenConfig,
  code: string
): Promise<{ openid: string; unionid?: string; nickname?: string }> {
  const tokenUrl = new URL("https://api.weixin.qq.com/sns/oauth2/access_token");
  tokenUrl.searchParams.set("appid", cfg.appId);
  tokenUrl.searchParams.set("secret", cfg.appSecret);
  tokenUrl.searchParams.set("code", code);
  tokenUrl.searchParams.set("grant_type", "authorization_code");

  const tokenRes = await fetch(tokenUrl.toString());
  const tokenJson = (await tokenRes.json()) as {
    errcode?: number;
    errmsg?: string;
    access_token?: string;
    openid?: string;
    unionid?: string;
  };
  if (tokenJson.errcode || !tokenJson.access_token || !tokenJson.openid) {
    throw new Error(tokenJson.errmsg ?? "微信 access_token 获取失败");
  }

  let nickname: string | undefined;
  try {
    const userUrl = new URL("https://api.weixin.qq.com/sns/userinfo");
    userUrl.searchParams.set("access_token", tokenJson.access_token);
    userUrl.searchParams.set("openid", tokenJson.openid);
    const userRes = await fetch(userUrl.toString());
    const userJson = (await userRes.json()) as { nickname?: string; errcode?: number };
    if (!userJson.errcode && userJson.nickname) nickname = userJson.nickname;
  } catch {
    /* userinfo 可选 */
  }

  return {
    openid: tokenJson.openid,
    unionid: tokenJson.unionid,
    nickname,
  };
}
