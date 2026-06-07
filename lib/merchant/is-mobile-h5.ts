/** 商户端 H5（与 Tailwind md 断点一致，不含小程序 WebView 单独逻辑） */
export function isMobileH5Viewport(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(max-width: 767px)").matches;
}

export const MOBILE_H5_MEDIA = "(max-width: 767px)";
