import { getBaiduMapServerAk } from "@/lib/env/baidu-lbs";
import { mapBaiduPoi, type BaiduPlaceResult } from "@/lib/baidu/place-types";

type BaiduRegionResponse = {
  status?: number;
  message?: string;
  results?: Parameters<typeof mapBaiduPoi>[0][];
};

export async function searchBaiduPlaces(opts: {
  keyword: string;
  city?: string;
  latitude?: number;
  longitude?: number;
}): Promise<{ status: number; message: string; results: BaiduPlaceResult[] }> {
  const ak = getBaiduMapServerAk();
  if (!ak) {
    return { status: -1, message: "未配置 BAIDU_MAP_SERVER_AK", results: [] };
  }

  const url = new URL("https://api.map.baidu.com/place/v3/region");
  url.searchParams.set("ak", ak);
  url.searchParams.set("query", opts.keyword);
  url.searchParams.set("region", opts.city && opts.city !== "全国" ? opts.city : "全国");
  url.searchParams.set("output", "json");
  url.searchParams.set("page_size", "15");
  url.searchParams.set("ret_coordtype", "gcj02ll");
  if (
    opts.latitude != null &&
    opts.longitude != null &&
    Number.isFinite(opts.latitude) &&
    Number.isFinite(opts.longitude)
  ) {
    url.searchParams.set("center", `${opts.latitude},${opts.longitude}`);
    url.searchParams.set("coord_type", "2");
    url.searchParams.set("filter", "sort_name:distance|sort_rule:1");
  }

  const res = await fetch(url.toString(), { cache: "no-store" });
  const body = (await res.json()) as BaiduRegionResponse;
  if (body.status !== 0) {
    return { status: body.status ?? -1, message: body.message ?? "搜索失败", results: [] };
  }

  const results = (body.results ?? [])
    .map(mapBaiduPoi)
    .filter((x): x is BaiduPlaceResult => x !== null);

  return { status: 0, message: "Success", results };
}
