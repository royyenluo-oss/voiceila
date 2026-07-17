const DEFAULT_CALLBACK_PATH = "/api/auth/wechat/callback";

export { DEFAULT_CALLBACK_PATH };

export function unwrapRedirectUriInput(raw: string): string {
  let s = raw.trim();
  if (/^https?%3A/i.test(s)) {
    try {
      s = decodeURIComponent(s);
    } catch {
      /* 保持原样 */
    }
  }
  return s;
}

export function normalizeRedirectUri(uri: string): string {
  const u = new URL(unwrapRedirectUriInput(uri));
  if (u.pathname.length > 1 && u.pathname.endsWith("/")) {
    u.pathname = u.pathname.slice(0, -1);
  }
  return u.href;
}

export function wechatCallbackDomain(redirectUri: string): string {
  return new URL(redirectUri).hostname;
}

/** WxLogin 要求传入「已 urlEncode 一次」的 redirect_uri */
export function encodeRedirectUriForWxLogin(redirectUri: string): string {
  return encodeURIComponent(normalizeRedirectUri(redirectUri));
}

/** 微信内置浏览器：公众号 / 网页 OAuth（非扫码） */
export function buildOAuth2AuthorizeUrl(
  appId: string,
  redirectUri: string,
  state: string,
  scope: "snsapi_userinfo" | "snsapi_base" = "snsapi_userinfo"
): string {
  const redirect = encodeURIComponent(normalizeRedirectUri(redirectUri));
  return (
    `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${appId}` +
    `&redirect_uri=${redirect}` +
    `&response_type=code&scope=${scope}` +
    `&state=${encodeURIComponent(state)}` +
    `#wechat_redirect`
  );
}

/** 新标签页直接打开：微信官方扫码页（与头条等站点一致） */
export function buildQrConnectUrl(appId: string, redirectUri: string, state: string): string {
  const redirect = encodeURIComponent(normalizeRedirectUri(redirectUri));
  return (
    `https://open.weixin.qq.com/connect/qrconnect?appid=${appId}` +
    `&redirect_uri=${redirect}` +
    `&response_type=code&scope=snsapi_login` +
    `&state=${encodeURIComponent(state)}` +
    `#wechat_redirect`
  );
}

export function isWechatLocalCallbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1") return true;
  if (/^192\.168\./.test(h) || /^10\./.test(h) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}
