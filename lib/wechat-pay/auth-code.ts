import { randomBytes } from "node:crypto";

/** 微信付款码：18 位数字，10–15 开头 */
export function isWechatAuthCode(code: string): boolean {
  const c = code.trim();
  return /^\d{18}$/.test(c) && /^1[0-5]/.test(c);
}

/** 支付宝付款码：16–24 位数字，25–30 开头 */
export function isAlipayAuthCode(code: string): boolean {
  const c = code.trim();
  return /^\d{16,24}$/.test(c) && /^2[5-9]/.test(c);
}

export function detectPaymentAuthCodeType(code: string): "wechat" | "alipay" | null {
  const c = code.trim();
  if (isWechatAuthCode(c)) return "wechat";
  if (isAlipayAuthCode(c)) return "alipay";
  return null;
}

/** @deprecated 仅微信；收银请用 isWechatAuthCode / isAlipayAuthCode */
export function isWechatOrAlipayAuthCode(code: string): boolean {
  return isWechatAuthCode(code) || isAlipayAuthCode(code);
}

export function yuanToFen(yuan: number): number {
  return Math.round(Math.round(yuan * 100));
}

export function buildOutTradeNo(prefix = "VW"): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = randomBytes(6).toString("hex").toUpperCase();
  return `${prefix}${ts}${rnd}`.slice(0, 32);
}
