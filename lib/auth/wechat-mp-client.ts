/**
 * H5 / 小程序 WebView 内调用微信能力的前端辅助（配置见 WECHAT_MP_*）
 */

export type MpConfigResponse = {
  ok?: boolean;
  mpConfigured?: boolean;
  openConfigured?: boolean;
};

export async function fetchWechatMpConfig(): Promise<MpConfigResponse> {
  const res = await fetch("/api/auth/wechat/mp-config", { cache: "no-store" });
  return (await res.json()) as MpConfigResponse;
}

/** 小程序 wx.login 后调用 */
export async function wechatMpLogin(jsCode: string) {
  const res = await fetch("/api/auth/wechat/mp-login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ code: jsCode }),
  });
  const j = (await res.json()) as {
    ok?: boolean;
    error?: string;
    requirePhoneBind?: boolean;
    user?: { id: string };
  };
  if (!res.ok || !j.ok) throw new Error(j.error ?? "小程序登录失败");
  return j;
}

/** getPhoneNumber 事件 detail.code */
export async function wechatMpBindPhone(phoneCode: string) {
  const res = await fetch("/api/auth/wechat/mp-phone", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ phoneCode }),
  });
  const j = (await res.json()) as { ok?: boolean; error?: string; phone?: string };
  if (!res.ok || !j.ok) throw new Error(j.error ?? "绑定手机号失败");
  return j;
}
