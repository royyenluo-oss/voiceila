import { getAmapWebServiceKey } from "@/lib/env/amap-lbs";
import type { AmapPlaceResult } from "@/lib/amap/place-search";

type AmapAroundResponse = {
  status?: string;
  info?: string;
  pois?: Array<{
    id?: string;
    name?: string;
    address?: string;
    location?: string;
    pname?: string;
    cityname?: string;
    adname?: string;
    distance?: string;
  }>;
};

function mapPoi(poi: NonNullable<AmapAroundResponse["pois"]>[number]): AmapPlaceResult | null {
  const [lngRaw, latRaw] = (poi.location ?? "").split(",");
  const longitude = Number(lngRaw);
  const latitude = Number(latRaw);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const region = [poi.pname, poi.cityname, poi.adname].filter(Boolean).join("");
  const address = poi.address?.trim() || region || poi.name || "";
  return {
    id: poi.id ?? "",
    name: poi.name ?? "",
    address: address.startsWith(region) ? address : `${region}${address}`.trim(),
    latitude,
    longitude,
    province: poi.pname?.trim(),
    city: poi.cityname?.trim(),
    district: poi.adname?.trim(),
  };
}

/** 高德周边 POI（按距离排序） */
export async function searchAmapAround(opts: {
  latitude: number;
  longitude: number;
  radius?: number;
}): Promise<{ status: number; message: string; results: AmapPlaceResult[] }> {
  const key = getAmapWebServiceKey();
  if (!key) {
    return { status: -1, message: "未配置 AMAP_WEBSERVICE_KEY", results: [] };
  }

  const url = new URL("https://restapi.amap.com/v3/place/around");
  url.searchParams.set("key", key);
  url.searchParams.set("location", `${opts.longitude},${opts.latitude}`);
  url.searchParams.set("radius", String(opts.radius ?? 2000));
  url.searchParams.set("sortrule", "distance");
  url.searchParams.set("offset", "20");
  url.searchParams.set("page", "1");
  url.searchParams.set("extensions", "base");
  url.searchParams.set(
    "keywords",
    "商务住宅|生活服务|购物服务|餐饮服务|公司企业|道路附属设施|地名地址信息"
  );

  const res = await fetch(url.toString(), { cache: "no-store" });
  const body = (await res.json()) as AmapAroundResponse;
  if (body.status !== "1") {
    return { status: Number(body.status) || -1, message: body.info ?? "周边检索失败", results: [] };
  }

  const results = (body.pois ?? [])
    .map(mapPoi)
    .filter((x): x is AmapPlaceResult => x !== null);

  return { status: 0, message: "Success", results };
}
