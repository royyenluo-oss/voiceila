import { getBaiduMapServerAk } from "@/lib/env/baidu-lbs";
import { mapBaiduPoi, type BaiduPlaceResult } from "@/lib/baidu/place-types";

type BaiduAroundResponse = {
  status?: number;
  message?: string;
  results?: Parameters<typeof mapBaiduPoi>[0][];
};

const NEARBY_QUERY = "美食$购物$生活服务$公司企业$商务楼宇$地名地址";

/** 百度周边 POI（按距离排序） */
export async function searchBaiduAround(opts: {
  latitude: number;
  longitude: number;
  radius?: number;
}): Promise<{ status: number; message: string; results: BaiduPlaceResult[] }> {
  const ak = getBaiduMapServerAk();
  if (!ak) {
    return { status: -1, message: "未配置 BAIDU_MAP_SERVER_AK", results: [] };
  }

  const url = new URL("https://api.map.baidu.com/place/v3/around");
  url.searchParams.set("ak", ak);
  url.searchParams.set("query", NEARBY_QUERY);
  url.searchParams.set("location", `${opts.latitude},${opts.longitude}`);
  url.searchParams.set("radius", String(opts.radius ?? 2000));
  url.searchParams.set("coord_type", "2");
  url.searchParams.set("ret_coordtype", "gcj02ll");
  url.searchParams.set("page_size", "20");
  url.searchParams.set("filter", "sort_name:distance|sort_rule:1");
  url.searchParams.set("output", "json");

  const res = await fetch(url.toString(), { cache: "no-store" });
  const body = (await res.json()) as BaiduAroundResponse;
  if (body.status !== 0) {
    return { status: body.status ?? -1, message: body.message ?? "周边检索失败", results: [] };
  }

  const results = (body.results ?? [])
    .map(mapBaiduPoi)
    .filter((x): x is BaiduPlaceResult => x !== null);

  return { status: 0, message: "Success", results };
}
