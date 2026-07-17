import { getTencentLbsSiteHost, getTencentLbsWebServiceKey } from "@/lib/env/tencent-lbs";

type GeocoderResponse = {
  status?: number;
  message?: string;
  result?: {
    address?: string;
    formatted_addresses?: { recommend?: string; rough?: string };
    address_component?: {
      province?: string;
      city?: string;
      district?: string;
      street?: string;
      street_number?: string;
    };
  };
};

export type ReverseGeocodeResult = {
  province: string;
  city: string;
  district: string;
  detail: string;
  formattedAddress: string;
};

function stripRegionPrefix(full: string, province: string, city: string, district: string): string {
  let rest = full.trim();
  for (const part of [province, city, district]) {
    if (!part) continue;
    const plain = part.replace(/(省|市|自治区|特别行政区)$/, "");
    if (rest.startsWith(part)) rest = rest.slice(part.length);
    else if (plain && rest.startsWith(plain)) rest = rest.slice(plain.length);
  }
  return rest.trim();
}

function buildDetail(
  component: NonNullable<GeocoderResponse["result"]>["address_component"],
  recommend: string,
  province: string,
  city: string,
  district: string,
  poiName?: string
): string {
  const street = [component?.street, component?.street_number].filter(Boolean).join("");
  const fromRecommend = stripRegionPrefix(recommend, province, city, district);
  let detail = street || fromRecommend;
  if (poiName?.trim()) {
    const poi = poiName.trim();
    if (!detail.includes(poi)) {
      detail = detail ? `${detail}${poi}` : poi;
    }
  }
  return detail.trim();
}

export async function reverseGeocodeTencent(
  latitude: number,
  longitude: number,
  request?: { headers: { get(name: string): string | null } },
  poiName?: string
): Promise<ReverseGeocodeResult | null> {
  const key = getTencentLbsWebServiceKey();
  if (!key) return null;

  const siteHost = getTencentLbsSiteHost(request);
  const url = new URL("https://apis.map.qq.com/ws/geocoder/v1/");
  url.searchParams.set("location", `${latitude},${longitude}`);
  url.searchParams.set("key", key);
  url.searchParams.set("get_poi", "0");

  const res = await fetch(url.toString(), {
    headers: { Referer: `https://${siteHost}/` },
    cache: "no-store",
  });
  const body = (await res.json()) as GeocoderResponse;
  if (body.status !== 0 || !body.result) return null;

  const comp = body.result.address_component ?? {};
  const province = comp.province?.trim() || "";
  const city = comp.city?.trim() || province;
  const district = comp.district?.trim() || "";
  const recommend =
    body.result.formatted_addresses?.recommend?.trim() ||
    body.result.address?.trim() ||
    "";
  const detail = buildDetail(comp, recommend, province, city, district, poiName);

  return {
    province,
    city,
    district,
    detail,
    formattedAddress: `${province} ${city} ${district} ${detail}`.trim(),
  };
}
