import { getTencentLbsWebServiceKey } from "@/lib/env/tencent-lbs";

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

export type TencentPlaceResult = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  province?: string;
  city?: string;
  district?: string;
};

function mapItems(items: TencentPlaceItem[]): TencentPlaceResult[] {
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

/** 腾讯周边 POI */
export async function searchTencentNearby(opts: {
  latitude: number;
  longitude: number;
  siteHost: string;
  radius?: number;
}): Promise<{ status: number; message: string; results: TencentPlaceResult[] }> {
  const key = getTencentLbsWebServiceKey();
  if (!key) {
    return { status: -1, message: "未配置 VITE_TENCENT_LBS_KEY", results: [] };
  }

  const url = new URL("https://apis.map.qq.com/ws/place/v1/search");
  url.searchParams.set("keyword", "商场|小区|写字楼|大厦|路|号");
  url.searchParams.set("page_size", "20");
  url.searchParams.set("key", key);
  url.searchParams.set(
    "boundary",
    `nearby(${opts.latitude},${opts.longitude},${opts.radius ?? 2000},1)`
  );

  const res = await fetch(url.toString(), {
    headers: { Referer: `https://${opts.siteHost}/` },
    cache: "no-store",
  });
  const body = (await res.json()) as TencentWsResponse;
  if (body.status !== 0) {
    return { status: body.status ?? -1, message: body.message ?? "周边检索失败", results: [] };
  }

  return { status: 0, message: "Success", results: mapItems(body.data ?? []) };
}
