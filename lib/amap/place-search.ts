import { getAmapWebServiceKey } from "@/lib/env/amap-lbs";

type AmapPoi = {
  id?: string;
  name?: string;
  address?: string;
  location?: string;
  pname?: string;
  cityname?: string;
  adname?: string;
};

type AmapTextResponse = {
  status?: string;
  info?: string;
  pois?: AmapPoi[];
};

export type AmapPlaceResult = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  province?: string;
  city?: string;
  district?: string;
};

export async function searchAmapPlaces(opts: {
  keyword: string;
  city?: string;
}): Promise<{ status: number; message: string; results: AmapPlaceResult[] }> {
  const key = getAmapWebServiceKey();
  if (!key) {
    return { status: -1, message: "未配置 AMAP_WEBSERVICE_KEY", results: [] };
  }

  const url = new URL("https://restapi.amap.com/v3/place/text");
  url.searchParams.set("key", key);
  url.searchParams.set("keywords", opts.keyword);
  url.searchParams.set("offset", "15");
  url.searchParams.set("page", "1");
  url.searchParams.set("extensions", "base");
  if (opts.city && opts.city !== "全国") {
    url.searchParams.set("city", opts.city);
    url.searchParams.set("citylimit", "false");
  }

  const res = await fetch(url.toString(), { cache: "no-store" });
  const body = (await res.json()) as AmapTextResponse;
  if (body.status !== "1") {
    return { status: Number(body.status) || -1, message: body.info ?? "搜索失败", results: [] };
  }

  const results = (body.pois ?? [])
    .map((poi): AmapPlaceResult | null => {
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
    })
    .filter((x): x is AmapPlaceResult => x !== null);

  return { status: 0, message: "Success", results };
}
