import { NextRequest } from "next/server";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { searchAmapPlaces } from "@/lib/amap/place-search";
import { searchBaiduPlaces } from "@/lib/baidu/place-search";
import { getMapProvider } from "@/lib/map/provider";
import { getPool } from "@/lib/db/pool";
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

function mapTencentItems(items: TencentPlaceItem[]) {
  return items.map((item) => {
    const parts = [item.province, item.city, item.district, item.address].filter(Boolean);
    const address = parts.join("") || item.address || "";
    return {
      id: item.id ?? "",
      name: item.title ?? "",
      address,
      latitude: item.location?.lat ?? 0,
      longitude: item.location?.lng ?? 0,
      province: item.province?.trim(),
      city: item.city?.trim(),
      district: item.district?.trim(),
    };
  });
}

async function callTencentWs(url: URL, siteHost: string): Promise<TencentWsResponse> {
  const res = await fetch(url.toString(), {
    headers: { Referer: `https://${siteHost}/` },
    cache: "no-store",
  });
  return (await res.json()) as TencentWsResponse;
}

async function searchTencentPlaces(
  req: NextRequest,
  keyword: string,
  region: string,
  lat?: number,
  lng?: number
): Promise<{ status: number; message: string; results: ReturnType<typeof mapTencentItems> }> {
  const key = getTencentLbsWebServiceKey();
  if (!key) return { status: -1, message: "未配置 VITE_TENCENT_LBS_KEY", results: [] };

  const siteHost = getTencentLbsSiteHost(req);
  const hasCoord = lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng);
  const city = region && region !== "全国" ? region : undefined;

  const suggestionUrl = new URL("https://apis.map.qq.com/ws/place/v1/suggestion");
  suggestionUrl.searchParams.set("keyword", keyword);
  suggestionUrl.searchParams.set("region", city ?? "全国");
  suggestionUrl.searchParams.set("region_fix", "0");
  suggestionUrl.searchParams.set("key", key);
  let body = await callTencentWs(suggestionUrl, siteHost);

  if (body.status === 0 && !(body.data?.length ?? 0)) {
    const searchUrl = new URL("https://apis.map.qq.com/ws/place/v1/search");
    searchUrl.searchParams.set("keyword", keyword);
    searchUrl.searchParams.set("page_size", "15");
    searchUrl.searchParams.set("key", key);
    if (hasCoord) {
      searchUrl.searchParams.set("boundary", `nearby(${lat},${lng},5000,1)`);
    } else if (city) {
      searchUrl.searchParams.set("boundary", `region(${city},0)`);
    } else {
      searchUrl.searchParams.set("boundary", "region(全国,0)");
    }
    body = await callTencentWs(searchUrl, siteHost);
  }

  if (body.status === 0 && !(body.data?.length ?? 0) && !city && !hasCoord) {
    for (const fallbackCity of ["上海", "北京", "广州", "深圳"]) {
      const retryUrl = new URL("https://apis.map.qq.com/ws/place/v1/search");
      retryUrl.searchParams.set("keyword", keyword);
      retryUrl.searchParams.set("page_size", "15");
      retryUrl.searchParams.set("key", key);
      retryUrl.searchParams.set("boundary", `region(${fallbackCity},0)`);
      const retry = await callTencentWs(retryUrl, siteHost);
      if (retry.status === 0 && (retry.data?.length ?? 0) > 0) {
        body = retry;
        break;
      }
    }
  }

  if (body.status !== 0) {
    return { status: body.status ?? -1, message: body.message ?? "搜索失败", results: [] };
  }

  return { status: 0, message: "Success", results: mapTencentItems(body.data ?? []) };
}

/** 按管理后台所选地图品牌搜索 POI */
export async function GET(req: NextRequest) {
  const keyword = req.nextUrl.searchParams.get("keyword")?.trim();
  if (!keyword) return jsonErr("缺少 keyword");

  const region = req.nextUrl.searchParams.get("region")?.trim() || "上海";
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  const hasCoord = Number.isFinite(lat) && Number.isFinite(lng);

  const provider = await getMapProvider(getPool());

  if (provider === "amap") {
    const out = await searchAmapPlaces({ keyword, city: region });
    return jsonOk({ provider, ...out });
  }

  if (provider === "baidu") {
    const out = await searchBaiduPlaces({
      keyword,
      city: region,
      latitude: hasCoord ? lat : undefined,
      longitude: hasCoord ? lng : undefined,
    });
    return jsonOk({ provider, ...out });
  }

  const out = await searchTencentPlaces(
    req,
    keyword,
    region,
    hasCoord ? lat : undefined,
    hasCoord ? lng : undefined
  );
  return jsonOk({ provider, ...out });
}
