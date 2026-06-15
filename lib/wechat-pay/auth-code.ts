/** 微信/支付宝付款码：18 位数字，1 开头第 2 位 0-5 */
export function isWechatAuthCode(code: string): boolean {
  const c = code.trim();
  return /^\d{18}$/.test(c) && /^1[0-5]/.test(c);
}

export function yuanToFen(yuan: number): number {
  return Math.round(Math.round(yuan * 100));
}

export function buildOutTradeNo(prefix = "VW"): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}${ts}${rnd}`.slice(0, 32);
}
