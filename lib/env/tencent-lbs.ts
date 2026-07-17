import { unwrapRedirectUriInput } from "@/lib/auth/wechat-redirect";

type OriginRequest = {
  headers: { get(name: string): string | null };
  nextUrl?: { protocol: string };
};

function hostnameFromUrl(raw: string): string | null {
  try {
    return new URL(unwrapRedirectUriInput(raw.trim())).hostname || null;
  } catch {
    return null;
  }
}

function firstEnv(...names: string[]): string {
  for (const name of names) {
    const v = process.env[name]?.trim();
    if (v) return v;
  }
  return "";
}

/**
 * 腾讯地图（legacy 单 Key 优先，对应 Voiceilamap / VITE_TENCENT_LBS_KEY）
 * 前端 locpicker 与后端 WebService 共用同一 Key。
 */
export function getTencentLbsSdkKey(): string {
  return firstEnv(
    "VITE_TENCENT_LBS_KEY",
    "TENCENT_LBS_KEY",
    "NEXT_PUBLIC_TENCENT_LBS_KEY",
    "NEXT_PUBLIC_TENCENT_LBS_SDK_KEY",
    "VITE_TENCENT_LBS_SDK_KEY",
    "TENCENT_LBS_SDK_KEY"
  );
}

export function getTencentLbsWebServiceKey(): string {
  return firstEnv(
    "VITE_TENCENT_LBS_KEY",
    "TENCENT_LBS_KEY",
    "NEXT_PUBLIC_TENCENT_LBS_KEY",
    "TENCENT_LBS_WEBSERVICE_KEY",
    "VITE_TENCENT_LBS_WEBSERVICE_KEY",
    "NEXT_PUBLIC_TENCENT_LBS_WEBSERVICE_KEY",
    "NEXT_PUBLIC_TENCENT_LBS_SDK_KEY",
    "VITE_TENCENT_LBS_SDK_KEY"
  );
}

/** locpicker referer = 控制台 Key 名称 */
export function getTencentLbsSdkReferer(): string {
  return firstEnv(
    "VITE_TENCENT_REFERRER",
    "TENCENT_LBS_REFERRER",
    "NEXT_PUBLIC_TENCENT_LBS_SDK_REFERRER",
    "VITE_TENCENT_LBS_SDK_REFERRER",
    "TENCENT_LBS_SDK_REFERRER",
    "TENCENT_LBS_APP_NAME",
    "Voiceilamap"
  );
}

/** @deprecated */
export function getTencentLbsKey(): string {
  return getTencentLbsSdkKey();
}

/** @deprecated */
export function getTencentLbsReferer(): string {
  return getTencentLbsSdkReferer();
}

export function getTencentLbsSiteHost(request?: OriginRequest): string {
  if (request) {
    const host =
      request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
      request.headers.get("host")?.trim();
    if (host) return host.split(":")[0];
  }

  const fromRedirect = process.env.WECHAT_OPEN_REDIRECT_URI
    ? hostnameFromUrl(process.env.WECHAT_OPEN_REDIRECT_URI)
    : null;
  if (fromRedirect) return fromRedirect;

  const site = process.env.VOICEILA_PUBLIC_ORIGIN?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (site) {
    const h = hostnameFromUrl(site);
    if (h) return h;
  }

  return "www.zhihongxuan.com";
}

export function isTencentLbsConfigured(): boolean {
  return Boolean(getTencentLbsSdkKey() && getTencentLbsSdkReferer());
}

/** @deprecated 已回归 legacy 单 Key */
export function isTencentLbsSplitConfigured(): boolean {
  return false;
}
