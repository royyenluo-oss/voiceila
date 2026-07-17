import { isWechatBrowser } from "@/lib/merchant/is-wechat-browser";
import { getLocationWithJssdk } from "@/lib/wechat/jssdk-client";
import { parseJsonResponse } from "@/lib/api/safe-json";

export const DEFAULT_CITY = "上海";
export const DEFAULT_COORD = { latitude: 31.230416, longitude: 121.473701 };

export const DEFAULT_PICK_LOCATE_HINT =
  "默认显示上海附近。点击「重新定位」并在弹窗中允许定位，可切换到您附近";

export type GeolocateErrorCode =
  | "denied"
  | "unavailable"
  | "timeout"
  | "unsupported"
  | "wechat-jssdk"
  | "unknown";

export type GeolocateError = {
  code: GeolocateErrorCode;
  message: string;
};

export type ResolvePickResult = {
  latitude: number;
  longitude: number;
  located: boolean;
  source: "wechat" | "browser" | "default";
  error?: GeolocateError;
};

export type ResolvePickOptions = {
  /** 用户点击「重新定位」等交互触发：强制重新请求权限，不使用缓存坐标 */
  userInitiated?: boolean;
};

/** 选点页首屏：不请求定位权限，直接使用默认坐标 */
export function getDefaultPickCoord(): ResolvePickResult {
  return {
    latitude: DEFAULT_COORD.latitude,
    longitude: DEFAULT_COORD.longitude,
    located: false,
    source: "default",
  };
}

async function fetchJssdkConfig(pageUrl: string) {
  const cfgRes = await fetch(`/api/auth/wechat/jssdk-config?url=${encodeURIComponent(pageUrl)}`);
  const cfg = await parseJsonResponse<{
    appId?: string;
    timestamp?: number;
    nonceStr?: string;
    signature?: string;
    error?: string;
  }>(cfgRes);
  if (!cfgRes.ok || !cfg.appId) {
    throw new Error(cfg.error ?? "微信 JSSDK 未配置");
  }
  return {
    appId: cfg.appId,
    timestamp: cfg.timestamp!,
    nonceStr: cfg.nonceStr!,
    signature: cfg.signature!,
  };
}

function mapBrowserGeoError(err: GeolocationPositionError): GeolocateError {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return {
        code: "denied",
        message: "浏览器已拒绝定位，请在地址栏或系统设置中允许本网站使用位置信息",
      };
    case err.POSITION_UNAVAILABLE:
      return {
        code: "unavailable",
        message: "无法获取当前位置，请确认设备定位服务已开启",
      };
    case err.TIMEOUT:
      return { code: "timeout", message: "定位超时，请稍后重试" };
    default:
      return { code: "unknown", message: "定位失败，请稍后重试" };
  }
}

function mapWechatGeoError(message: string): GeolocateError {
  const lower = message.toLowerCase();
  if (lower.includes("permission") || lower.includes("auth") || message.includes("拒绝")) {
    return {
      code: "denied",
      message: "微信未授权定位，请在微信弹窗中允许，或到 设置 → 隐私 → 定位 中开启",
    };
  }
  if (lower.includes("timeout")) {
    return { code: "timeout", message: "微信定位超时，请稍后重试" };
  }
  return {
    code: "wechat-jssdk",
    message: message.includes("getLocation") ? message : `微信定位失败：${message}`,
  };
}

async function getBrowserCoord(opts?: {
  fresh?: boolean;
}): Promise<
  | { ok: true; latitude: number; longitude: number }
  | { ok: false; error: GeolocateError }
> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return {
      ok: false,
      error: { code: "unsupported", message: "当前浏览器不支持定位" },
    };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          ok: true,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      (err) => resolve({ ok: false, error: mapBrowserGeoError(err) }),
      {
        enableHighAccuracy: true,
        timeout: opts?.fresh ? 20_000 : 12_000,
        maximumAge: opts?.fresh ? 0 : 60_000,
      }
    );
  });
}

async function getWechatCoord(opts?: {
  rejectOnFail?: boolean;
}): Promise<
  | { ok: true; latitude: number; longitude: number }
  | { ok: false; error: GeolocateError }
> {
  try {
    const wxCoord = await getLocationWithJssdk(window.location.href, fetchJssdkConfig, {
      rejectOnFail: opts?.rejectOnFail,
    });
    if (wxCoord?.latitude != null && wxCoord?.longitude != null) {
      return { ok: true, latitude: wxCoord.latitude, longitude: wxCoord.longitude };
    }
    return {
      ok: false,
      error: {
        code: "wechat-jssdk",
        message: "微信定位未返回坐标，请点击「重新定位」并在弹窗中允许",
      },
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "微信定位失败";
    return { ok: false, error: mapWechatGeoError(msg) };
  }
}

/**
 * 选点页定位：微信内优先 JSSDK getLocation，否则浏览器 Geolocation。
 * 页面首次进入可能因无用户手势而失败；用户点击「重新定位」时应传 userInitiated: true。
 */
export async function resolvePickLocationCoord(
  opts?: ResolvePickOptions
): Promise<ResolvePickResult> {
  if (typeof window === "undefined") {
    return { ...DEFAULT_COORD, located: false, source: "default" };
  }

  const fresh = opts?.userInitiated ?? false;
  let lastError: GeolocateError | undefined;

  if (isWechatBrowser()) {
    const wx = await getWechatCoord({ rejectOnFail: fresh });
    if (wx.ok) {
      return {
        latitude: wx.latitude,
        longitude: wx.longitude,
        located: true,
        source: "wechat",
      };
    }
    lastError = wx.error;
  }

  const browser = await getBrowserCoord({ fresh });
  if (browser.ok) {
    return {
      latitude: browser.latitude,
      longitude: browser.longitude,
      located: true,
      source: "browser",
    };
  }
  lastError = browser.error;

  return {
    ...DEFAULT_COORD,
    located: false,
    source: "default",
    error: lastError,
  };
}

/** @deprecated 使用 ResolvePickResult */
export type ResolvedCoord = Pick<ResolvePickResult, "latitude" | "longitude" | "located">;
