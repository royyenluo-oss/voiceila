/**
 * 微信小程序（与微信开放平台网站应用 WECHAT_OPEN_* 分离）
 * 环境变量：WECHAT_MP_APP_ID、WECHAT_MP_APP_SECRET
 * 手机号：button open-type="getPhoneNumber" → 前端 code → POST /api/auth/wechat/mp-phone
 * @see https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/getPhoneNumber.html
 */

export type WechatMpConfig = {
  appId: string;
  appSecret: string;
};

export function getWechatMpConfig(): WechatMpConfig | null {
  const appId = process.env.WECHAT_MP_APP_ID?.trim();
  const appSecret = process.env.WECHAT_MP_APP_SECRET?.trim();
  if (!appId || !appSecret) return null;
  return { appId, appSecret };
}

export function isWechatMpConfigured(): boolean {
  return getWechatMpConfig() !== null;
}

let cachedToken: { token: string; expiresAt: number } | null = null;

export async function getWechatMpAccessToken(cfg: WechatMpConfig): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }
  const url = new URL("https://api.weixin.qq.com/cgi-bin/token");
  url.searchParams.set("grant_type", "client_credential");
  url.searchParams.set("appid", cfg.appId);
  url.searchParams.set("secret", cfg.appSecret);
  const res = await fetch(url.toString());
  const j = (await res.json()) as { access_token?: string; expires_in?: number; errcode?: number; errmsg?: string };
  if (j.errcode || !j.access_token) {
    throw new Error(j.errmsg ?? "获取小程序 access_token 失败");
  }
  cachedToken = {
    token: j.access_token,
    expiresAt: Date.now() + (j.expires_in ?? 7200) * 1000,
  };
  return j.access_token;
}

export async function code2Session(cfg: WechatMpConfig, jsCode: string) {
  const url = new URL("https://api.weixin.qq.com/sns/jscode2session");
  url.searchParams.set("appid", cfg.appId);
  url.searchParams.set("secret", cfg.appSecret);
  url.searchParams.set("js_code", jsCode);
  url.searchParams.set("grant_type", "authorization_code");
  const res = await fetch(url.toString());
  const j = (await res.json()) as {
    errcode?: number;
    errmsg?: string;
    openid?: string;
    session_key?: string;
    unionid?: string;
  };
  if (j.errcode || !j.openid) {
    throw new Error(j.errmsg ?? "小程序登录失败");
  }
  return { openid: j.openid, sessionKey: j.session_key, unionid: j.unionid };
}

/** getPhoneNumber 返回的 code 换取手机号（需已配置 WECHAT_MP_*） */
export async function getPhoneNumberByCode(cfg: WechatMpConfig, phoneCode: string): Promise<string> {
  const accessToken = await getWechatMpAccessToken(cfg);
  const res = await fetch(
    `https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${encodeURIComponent(accessToken)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: phoneCode }),
    }
  );
  const j = (await res.json()) as {
    errcode?: number;
    errmsg?: string;
    phone_info?: { purePhoneNumber?: string; phoneNumber?: string };
  };
  if (j.errcode || !j.phone_info) {
    throw new Error(j.errmsg ?? "获取微信手机号失败");
  }
  const phone = (j.phone_info.purePhoneNumber ?? j.phone_info.phoneNumber ?? "").replace(/\D/g, "");
  if (!/^1\d{10}$/.test(phone)) {
    throw new Error("微信返回的手机号无效");
  }
  return phone;
}
