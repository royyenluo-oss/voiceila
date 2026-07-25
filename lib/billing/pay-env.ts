/** 套餐收银台：按运行环境决定可用支付渠道 */

export type PayClientEnv = "miniprogram" | "wechat_browser" | "other";

export function resolvePayClientEnv(input: {
  isMiniProgram?: boolean;
  isWechatBrowser?: boolean;
}): PayClientEnv {
  if (input.isMiniProgram) return "miniprogram";
  if (input.isWechatBrowser) return "wechat_browser";
  return "other";
}

/** 微信/小程序内仅微信；其它环境支付宝+微信 */
export function availablePayChannels(env: PayClientEnv): Array<"wechat" | "alipay"> {
  if (env === "miniprogram" || env === "wechat_browser") return ["wechat"];
  return ["alipay", "wechat"];
}
