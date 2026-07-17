/** 是否在微信小程序 web-view 内 */
export function isMiniProgramWebView(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { __wxjs_environment?: string };
  return w.__wxjs_environment === "miniprogram" || /miniProgram/i.test(navigator.userAgent || "");
}

/** web-view 内须整页跳转，Next.js router.replace 常不生效 */
export function mpHardNavigate(path: string) {
  if (typeof window === "undefined") return;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  window.location.replace(`${window.location.origin}${normalized}`);
}

/** 商户 H5：小程序 web-view 用整页跳，普通浏览器用 router */
export function merchantNavigate(
  path: string,
  router?: { replace: (href: string) => void; refresh?: () => void }
) {
  if (isMiniProgramWebView()) {
    mpHardNavigate(path);
    return;
  }
  router?.replace(path);
  router?.refresh?.();
}

/** 小程序 web-view 内调用原生页面 */
export function redirectMiniProgram(
  path: string,
  mode: "redirectTo" | "reLaunch" | "navigateTo" = "reLaunch"
) {
  if (typeof window === "undefined") return;

  const run = () => {
    const mp = (
      window as unknown as {
        wx?: { miniProgram?: Record<string, (o: { url: string }) => void> };
      }
    ).wx?.miniProgram;
    const api = mp?.[mode] ?? mp?.reLaunch ?? mp?.redirectTo;
    api?.({ url: path });
  };

  const w = window as unknown as { wx?: { miniProgram?: unknown } };
  if (w.wx?.miniProgram) {
    run();
    return;
  }
  document.addEventListener("WeixinJSBridgeReady", run, { once: true });
}
