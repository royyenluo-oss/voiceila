type WxJssdk = {
  config: (cfg: Record<string, unknown>) => void;
  ready: (fn: () => void) => void;
  error: (fn: (err: unknown) => void) => void;
  checkJsApi?: (opts: {
    jsApiList: string[];
    success?: (res: { checkResult?: Record<string, boolean>; errMsg?: string }) => void;
    fail?: (err: unknown) => void;
  }) => void;
  invoke?: (api: string, opts: Record<string, unknown>, cb?: (res: unknown) => void) => void;
  getLocation?: (opts: {
    type?: string;
    success: (res: { latitude: number; longitude: number }) => void;
    fail: (err: unknown) => void;
  }) => void;
};

const SCRIPT_URL = "https://res.wx.qq.com/open/js/jweixin-1.6.0.js";
const SCRIPT_ID = "voiceila-jweixin-script";

export function isJssdkDebugEnabled(): boolean {
  if (typeof window !== "undefined") {
    const w = window as Window & { __VOICEILA_JSSDK_DEBUG?: boolean };
    if (w.__VOICEILA_JSSDK_DEBUG) return true;
    try {
      if (sessionStorage.getItem("voiceila_jssdk_debug") === "1") return true;
    } catch {
      /* ignore */
    }
  }
  return (
    process.env.NEXT_PUBLIC_WX_JSSDK_DEBUG === "1" ||
    process.env.WX_JSSDK_DEBUG === "1"
  );
}

export function formatWxError(err: unknown): string {
  if (!err) return "未知错误";
  if (typeof err === "string") return err;
  if (typeof err === "object") {
    const o = err as { errMsg?: string; errCode?: number };
    if (o.errMsg) return o.errCode != null ? `${o.errMsg} (errCode=${o.errCode})` : o.errMsg;
    return JSON.stringify(err);
  }
  return String(err);
}

function pickOfficialJssdk(): WxJssdk | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { jWeixin?: WxJssdk; wx?: WxJssdk };
  if (w.jWeixin?.config) return w.jWeixin;
  if (w.wx?.config) return w.wx;
  return null;
}

export function loadOfficialJssdk(): Promise<WxJssdk> {
  const existing = pickOfficialJssdk();
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve, reject) => {
    const finish = () => {
      const api = pickOfficialJssdk();
      if (!api?.config) {
        reject(new Error("微信 JSSDK 未就绪，请确认在微信内打开且已配置 JS 安全域名"));
        return;
      }
      resolve(api);
    };

    const old = document.getElementById(SCRIPT_ID);
    if (old) {
      old.addEventListener("load", () => finish(), { once: true });
      old.addEventListener("error", () => reject(new Error("微信 JSSDK 加载失败")), { once: true });
      window.setTimeout(finish, 0);
      return;
    }

    const s = document.createElement("script");
    s.id = SCRIPT_ID;
    s.src = SCRIPT_URL;
    s.async = true;
    s.onload = () => window.setTimeout(finish, 50);
    s.onerror = () => reject(new Error("微信 JSSDK 加载失败"));
    document.head.appendChild(s);
  });
}

async function configJssdk(
  pageUrl: string,
  fetchConfig: (url: string) => Promise<{
    appId: string;
    timestamp: number;
    nonceStr: string;
    signature: string;
    jsApiList?: string[];
  }>,
  jsApiList: string[]
) {
  const wxApi = await loadOfficialJssdk();
  const signUrl = pageUrl.split("#")[0];
  const cfg = await fetchConfig(signUrl);
  const debug = isJssdkDebugEnabled();

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    wxApi.config({
      debug,
      appId: cfg.appId,
      timestamp: cfg.timestamp,
      nonceStr: cfg.nonceStr,
      signature: cfg.signature,
      jsApiList,
    });
    wxApi.ready(() => {
      if (!settled) {
        settled = true;
        resolve();
      }
    });
    wxApi.error((err) => {
      if (!settled) {
        settled = true;
        reject(new Error(`wx.config 失败: ${formatWxError(err)}`));
      }
    });
  });

  return wxApi;
}

/**
 * 公众号网页 JSSDK 1.6.0 官方文档仅含 getLocation / openLocation，不含 chooseLocation。
 * 地图选点统一走腾讯 locpicker 组件。
 */
export async function checkJssdkApis(
  pageUrl: string,
  fetchConfig: (url: string) => Promise<{
    appId: string;
    timestamp: number;
    nonceStr: string;
    signature: string;
    jsApiList?: string[];
  }>,
  jsApiList: string[]
): Promise<Record<string, boolean>> {
  const wxApi = await configJssdk(pageUrl, fetchConfig, jsApiList);
  if (typeof wxApi.checkJsApi !== "function") {
    return Object.fromEntries(jsApiList.map((name) => [name, false]));
  }
  return new Promise((resolve) => {
    wxApi.checkJsApi!({
      jsApiList,
      success: (res) => resolve(res.checkResult ?? {}),
      fail: () => resolve(Object.fromEntries(jsApiList.map((name) => [name, false]))),
    });
  });
}

/** 微信内：仅用于获取当前坐标，供腾讯选点组件 coord 参数预填 */
export async function getLocationWithJssdk(
  pageUrl: string,
  fetchConfig: (url: string) => Promise<{
    appId: string;
    timestamp: number;
    nonceStr: string;
    signature: string;
    jsApiList?: string[];
  }>,
  opts?: { rejectOnFail?: boolean }
): Promise<{ latitude: number; longitude: number; coordtype: 5 } | null> {
  try {
    const wxApi = await configJssdk(pageUrl, fetchConfig, ["getLocation"]);
    if (typeof wxApi.getLocation !== "function") return null;
    return await new Promise((resolve, reject) => {
      wxApi.getLocation!({
        type: "gcj02",
        success: (res) => {
          const raw = res as { latitude?: number; longitude?: number; lat?: number; lng?: number };
          const latitude = Number(raw.latitude ?? raw.lat);
          const longitude = Number(raw.longitude ?? raw.lng);
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
            resolve(null);
            return;
          }
          resolve({ latitude, longitude, coordtype: 5 });
        },
        fail: (err) => {
          if (opts?.rejectOnFail || isJssdkDebugEnabled()) {
            reject(new Error(`getLocation 失败: ${formatWxError(err)}`));
            return;
          }
          resolve(null);
        },
      });
    });
  } catch (e) {
    if (isJssdkDebugEnabled()) throw e;
    return null;
  }
}
