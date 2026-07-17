import { createHash, randomBytes } from "crypto";

type TokenCache = { token: string; expiresAt: number };
type TicketCache = { ticket: string; expiresAt: number };

let accessTokenCache: TokenCache | null = null;
let jsapiTicketCache: TicketCache | null = null;

function getOfficialCredentials(): { appId: string; appSecret: string } | null {
  const appId = process.env.WX_OFFICIAL_APPID?.trim();
  const appSecret = process.env.WX_OFFICIAL_SECRET?.trim();
  if (!appId || !appSecret) return null;
  return { appId, appSecret };
}

async function fetchOfficialAccessToken(appId: string, appSecret: string): Promise<string> {
  if (accessTokenCache && accessTokenCache.expiresAt > Date.now() + 60_000) {
    return accessTokenCache.token;
  }
  const url = new URL("https://api.weixin.qq.com/cgi-bin/token");
  url.searchParams.set("grant_type", "client_credential");
  url.searchParams.set("appid", appId);
  url.searchParams.set("secret", appSecret);
  const res = await fetch(url.toString());
  const j = (await res.json()) as { access_token?: string; expires_in?: number; errcode?: number; errmsg?: string };
  if (j.errcode || !j.access_token) {
    throw new Error(j.errmsg ?? "获取公众号 access_token 失败");
  }
  accessTokenCache = {
    token: j.access_token,
    expiresAt: Date.now() + (j.expires_in ?? 7200) * 1000,
  };
  return j.access_token;
}

async function fetchJsapiTicket(accessToken: string): Promise<string> {
  if (jsapiTicketCache && jsapiTicketCache.expiresAt > Date.now() + 60_000) {
    return jsapiTicketCache.ticket;
  }
  const url = new URL("https://api.weixin.qq.com/cgi-bin/ticket/getticket");
  url.searchParams.set("access_token", accessToken);
  url.searchParams.set("type", "jsapi");
  const res = await fetch(url.toString());
  const j = (await res.json()) as { ticket?: string; expires_in?: number; errcode?: number; errmsg?: string };
  if (j.errcode !== 0 || !j.ticket) {
    throw new Error(j.errmsg ?? "获取 jsapi_ticket 失败");
  }
  jsapiTicketCache = {
    ticket: j.ticket,
    expiresAt: Date.now() + (j.expires_in ?? 7200) * 1000,
  };
  return j.ticket;
}

export type WechatJssdkConfig = {
  appId: string;
  timestamp: number;
  nonceStr: string;
  signature: string;
};

/** 生成 wx.config 所需签名（url 不含 hash） */
export async function buildWechatJssdkConfig(pageUrl: string): Promise<WechatJssdkConfig | null> {
  const cred = getOfficialCredentials();
  if (!cred) return null;

  const url = pageUrl.split("#")[0];
  const accessToken = await fetchOfficialAccessToken(cred.appId, cred.appSecret);
  const ticket = await fetchJsapiTicket(accessToken);
  const timestamp = Math.floor(Date.now() / 1000);
  const nonceStr = randomBytes(8).toString("hex");
  const raw = [`jsapi_ticket=${ticket}`, `noncestr=${nonceStr}`, `timestamp=${timestamp}`, `url=${url}`]
    .sort()
    .join("&");
  const signature = createHash("sha1").update(raw).digest("hex");

  return {
    appId: cred.appId,
    timestamp,
    nonceStr,
    signature,
  };
}
