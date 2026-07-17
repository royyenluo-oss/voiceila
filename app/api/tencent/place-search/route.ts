import { NextRequest } from "next/server";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getTencentLbsWebServiceKey, getTencentLbsSiteHost } from "@/lib/env/tencent-lbs";

type TencentPlaceItem = {
  id?: string;
  title?: string;
  address?: string;
  location?: { lat: number; lng: number };
  province?: string;
  city?: string;
  district?: string;
};

type TencentWsResponse = {
  status?: number;
  message?: string;
  data?: TencentPlaceItem[];
};

export type PlaceSearchResult = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
};

function mapItems(items: TencentPlaceItem[]): PlaceSearchResult[] {
  return items.map((item) => {
    const parts = [item.province, item.city, item.district, item.address].filter(Boolean);
    const address = parts.join("") || item.address || "";
    return {
      id: item.id ?? "",
      name: item.title ?? "",
      address,
      latitude: item.location?.lat ?? 0,
      longitude: item.location?.lng ?? 0,
    };
  });
}

async function callTencentWs(
  url: URL,
  siteHost: string
): Promise<TencentWsResponse> {
  const res = await fetch(url.toString(), {
    headers: { Referer: `https://${siteHost}/` },
    cache: "no-store",
  });
  return (await res.json()) as TencentWsResponse;
}

/** 关键词输入提示（短词如「万达」比 place/search 更稳定） */
async function searchBySuggestion(
  keyword: string,
  region: string,
  key: string,
  siteHost: string
): Promise<TencentWsResponse> {
  const url = new URL("https://apis.map.qq.com/ws/place/v1/suggestion");
  url.searchParams.set("keyword", keyword);
  url.searchParams.set("region", region);
  url.searchParams.set("region_fix", "0");
  url.searchParams.set("key", key);
  return callTencentWs(url, siteHost);
}

/** 区域/周边检索 */
async function searchByPlace(
  keyword: string,
  key: string,
  siteHost: string,
  opts: { region?: string; lat?: number; lng?: number }
): Promise<TencentWsResponse> {
  const url = new URL("https://apis.map.qq.com/ws/place/v1/search");
  url.searchParams.set("keyword", keyword);
  url.searchParams.set("page_size", "15");
  url.searchParams.set("key", key);

  if (Number.isFinite(opts.lat) && Number.isFinite(opts.lng)) {
    url.searchParams.set("boundary", `nearby(${opts.lat},${opts.lng},5000,1)`);
  } else if (opts.region) {
    url.searchParams.set("boundary", `region(${opts.region},0)`);
  } else {
    url.searchParams.set("boundary", "region(全国,0)");
  }

  return callTencentWs(url, siteHost);
}

/** 服务端代理腾讯地点搜索 */
export async function GET(req: NextRequest) {
  const keyword = req.nextUrl.searchParams.get("keyword")?.trim();
  if (!keyword) return jsonErr("缺少 keyword");

  const key = getTencentLbsWebServiceKey();
  if (!key) return jsonErr("未配置腾讯 WebService Key（TENCENT_LBS_WEBSERVICE_KEY）", 503);

  const siteHost = getTencentLbsSiteHost(req);
  const region = req.nextUrl.searchParams.get("region")?.trim() || "全国";
  const lat = req.nextUrl.searchParams.get("lat");
  const lng = req.nextUrl.searchParams.get("lng");
  const latN = lat ? Number(lat) : NaN;
  const lngN = lng ? Number(lng) : NaN;
  const hasCoord = Number.isFinite(latN) && Number.isFinite(lngN);

  // 1) 输入提示（短关键词友好）
  let body = await searchBySuggestion(keyword, region, key, siteHost);

  // 2) 无结果时改用区域检索（需具体城市，全国常为空）
  if (body.status === 0 && !(body.data?.length ?? 0)) {
    body = await searchByPlace(keyword, key, siteHost, {
      region: region !== "全国" ? region : undefined,
      lat: hasCoord ? latN : undefined,
      lng: hasCoord ? lngN : undefined,
    });
  }

  // 3) 仍无结果且未指定城市：用 suggestion 的全国结果已试过，再试常见默认城市
  if (body.status === 0 && !(body.data?.length ?? 0) && region === "全国" && !hasCoord) {
    for (const city of ["上海", "北京", "广州", "深圳"]) {
      const retry = await searchByPlace(keyword, key, siteHost, { region: city });
      if (retry.status === 0 && (retry.data?.length ?? 0) > 0) {
        body = retry;
        break;
      }
    }
  }

  if (body.status !== 0) {
    return jsonOk({
      status: body.status,
      message: body.message ?? "搜索失败",
      results: [],
    });
  }

  return jsonOk({
    status: 0,
    message: "Success",
    results: mapItems(body.data ?? []),
  });
}
