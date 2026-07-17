import { buildWechatJssdkConfig } from "@/lib/auth/wechat-jssdk";
import {
  getTencentLbsSdkKey,
  getTencentLbsSdkReferer,
  getTencentLbsSiteHost,
  getTencentLbsWebServiceKey,
  isTencentLbsSplitConfigured,
} from "@/lib/env/tencent-lbs";

type TencentWsResponse = {
  status?: number;
  message?: string;
  request_id?: string;
  data?: unknown[];
};

async function probePlaceSearch(
  key: string,
  refererHeader: string
): Promise<{
  referer: string;
  status: number | null;
  message: string;
  count: number;
}> {
  if (!key) {
    return { referer: refererHeader, status: null, message: "未配置 WebService Key", count: 0 };
  }

  const url = new URL("https://apis.map.qq.com/ws/place/v1/search");
  url.searchParams.set("keyword", "上海");
  url.searchParams.set("boundary", "region(上海,0)");
  url.searchParams.set("page_size", "3");
  url.searchParams.set("key", key);

  const res = await fetch(url.toString(), {
    headers: { Referer: refererHeader },
    cache: "no-store",
  });
  const body = (await res.json()) as TencentWsResponse;
  return {
    referer: refererHeader,
    status: body.status ?? null,
    message: body.message ?? "",
    count: Array.isArray(body.data) ? body.data.length : 0,
  };
}

export async function runTencentLbsDiagnostic(request?: {
  headers: { get(name: string): string | null };
  nextUrl?: { protocol: string };
}) {
  const sdkKey = getTencentLbsSdkKey();
  const wsKey = getTencentLbsWebServiceKey();
  const refererName = getTencentLbsSdkReferer();
  const siteHost = getTencentLbsSiteHost(request);
  const splitKeys = isTencentLbsSplitConfigured();

  const probes = await Promise.all([
    probePlaceSearch(wsKey, `https://${siteHost}/`),
    probePlaceSearch(wsKey, "https://mapapi.qq.com/"),
    probePlaceSearch(wsKey, "https://apis.map.qq.com/"),
    probePlaceSearch(wsKey, "https://3gimg.qq.com/"),
  ]);

  let wechatJssdk: Record<string, unknown> = { configured: false };
  try {
    const cfg = await buildWechatJssdkConfig(`https://${siteHost}/onboarding/register`);
    wechatJssdk = cfg
      ? {
          configured: true,
          appId: cfg.appId,
          signaturePreview: `${cfg.signature.slice(0, 8)}…`,
          note: "签名接口正常；公众号 JSSDK 1.6.0 不含 chooseLocation，选点请用腾讯地图组件",
        }
      : { configured: false, note: "未配置 WX_OFFICIAL_APPID / WX_OFFICIAL_SECRET" };
  } catch (e) {
    wechatJssdk = {
      configured: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }

  const primary = probes[0];
  const mapapiProbe = probes.find((p) => p.referer.includes("mapapi.qq.com"));
  const quotaExceeded = probes.some((p) => p.status === 121);
  const domainDenied = probes.some((p) => p.status === 110);
  const mapapiDenied = mapapiProbe?.status === 110;

  return {
    tencent: {
      splitKeys,
      sdkKeyConfigured: Boolean(sdkKey),
      sdkKeyPreview: sdkKey ? `${sdkKey.slice(0, 8)}…` : "",
      sdkRefererName: refererName,
      webServiceKeyConfigured: Boolean(wsKey),
      webServiceKeyPreview: wsKey ? `${wsKey.slice(0, 8)}…` : "",
      sameKeyForBoth: Boolean(sdkKey && wsKey && sdkKey === wsKey),
      siteHost,
      probes,
      locpickerWhitelist: [
        siteHost,
        siteHost.replace(/^www\./, ""),
        "mapapi.qq.com",
        "apis.map.qq.com",
        "3gimg.qq.com",
        "map.qq.com",
      ].filter((v, i, a) => v && a.indexOf(v) === i),
      interpretation: !splitKeys
        ? "建议配置 TENCENT_LBS_WEBSERVICE_KEY + NEXT_PUBLIC_TENCENT_LBS_SDK_KEY 拆分，避免选点消耗 WebService 配额。"
        : quotaExceeded
          ? "status 121：WebService Key 今日配额已用尽（SDK 选点不受影响）。"
          : mapapiDenied
            ? "status 110：mapapi.qq.com 未在 WebService Key 白名单。腾讯选点页列表可能失败；PC 站内搜索不受影响。"
            : domainDenied
              ? "status 110：部分域名未在 WebService Key 白名单，请加入 locpickerWhitelist。"
              : primary.status === 0
                ? "WebService Key 探测正常；SDK Key 用于微信/前端选点（referer 须与控制台 Key 名称一致）。"
                : primary.message || "请查看各探测项 status/message",
    },
    wechatJssdk,
    jssdkDebugEnabled:
      process.env.WX_JSSDK_DEBUG === "1" || process.env.NEXT_PUBLIC_WX_JSSDK_DEBUG === "1",
  };
}
