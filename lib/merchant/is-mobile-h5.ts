import { isMiniProgramWebView } from "@/lib/miniprogram-bridge";

/** 商户端 H5（与 Tailwind md 断点一致；小程序 web-view 强制走 H5） */
export function isMobileH5Viewport(): boolean {
  if (typeof window === "undefined") return false;
  if (isMiniProgramWebView()) return true;
  return window.matchMedia("(max-width: 767px)").matches;
}

export const MOBILE_H5_MEDIA = "(max-width: 767px)";

/** 监听 H5 模式变化（含小程序 web-view） */
export function watchMobileH5Viewport(onChange: (mobile: boolean) => void): () => void {
  const sync = () => onChange(isMobileH5Viewport());
  sync();
  const mq = window.matchMedia(MOBILE_H5_MEDIA);
  mq.addEventListener("change", sync);
  return () => mq.removeEventListener("change", sync);
}
