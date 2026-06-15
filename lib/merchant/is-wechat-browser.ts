/** 是否在微信内置浏览器（非小程序 WebView 也可用 UA 判断） */
export function isWechatBrowser(): boolean {
  if (typeof navigator === "undefined") return false;
  return /MicroMessenger/i.test(navigator.userAgent || "");
}
