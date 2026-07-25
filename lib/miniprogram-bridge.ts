/** 是否在微信小程序 web-view 内 */
export function isMiniProgramWebView(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { __wxjs_environment?: string };
  return w.__wxjs_environment === "miniprogram" || /miniProgram/i.test(navigator.userAgent || "");
}

/** 异步确认（桥未注入时 getEnv 更准） */
export function detectMiniProgramAsync(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (isMiniProgramWebView()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const mp = (
      window as unknown as {
        wx?: { miniProgram?: { getEnv?: (cb: (r: { miniprogram?: boolean }) => void) => void } };
      }
    ).wx?.miniProgram;
    if (!mp?.getEnv) {
      resolve(false);
      return;
    }
    let done = false;
    const finish = (v: boolean) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    try {
      mp.getEnv((r) => finish(Boolean(r?.miniprogram)));
    } catch {
      finish(false);
      return;
    }
    window.setTimeout(() => finish(isMiniProgramWebView()), 400);
  });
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

/** 小程序 web-view 内调用原生页面；返回是否成功发起跳转 */
export function redirectMiniProgram(
  path: string,
  mode: "redirectTo" | "reLaunch" | "navigateTo" = "reLaunch"
): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);

  const normalized = path.startsWith("/") ? path : `/${path}`;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    const invoke = (attempt: number) => {
      const mp = (
        window as unknown as {
          wx?: {
            miniProgram?: Record<
              string,
              (o: {
                url: string;
                success?: () => void;
                fail?: (e: { errMsg?: string }) => void;
              }) => void
            >;
          };
        }
      ).wx?.miniProgram;

      if (!mp) {
        if (attempt < 25) {
          window.setTimeout(() => invoke(attempt + 1), 40);
          return;
        }
        finish(false);
        return;
      }

      const api = mp[mode] ?? mp.navigateTo ?? mp.redirectTo ?? mp.reLaunch;
      if (!api) {
        finish(false);
        return;
      }

      try {
        api({
          url: normalized,
          success: () => finish(true),
          fail: (err) => {
            console.warn("[redirectMiniProgram] fail", mode, err?.errMsg);
            if (mode === "navigateTo" && mp.redirectTo) {
              mp.redirectTo({
                url: normalized,
                success: () => finish(true),
                fail: () => finish(false),
              });
              return;
            }
            finish(false);
          },
        });
      } catch {
        finish(false);
      }
    };

    invoke(0);
    document.addEventListener(
      "WeixinJSBridgeReady",
      () => {
        if (!settled) invoke(0);
      },
      { once: true }
    );
  });
}
