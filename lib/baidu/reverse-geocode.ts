import { getBaiduMapServerAk } from "@/lib/env/baidu-lbs";

type BaiduRegeoResponse = {
  status?: number;
  message?: string;
  result?: {
    formatted_address?: string;
    addressComponent?: {
      province?: string;
      city?: string;
      district?: string;
      town?: string;
      street?: string;
      street_number?: string;
    };
  };
};

export type BaiduReverseGeocodeResult = {
  province: string;
  city: string;
  district: string;
  detail: string;
  formattedAddress: string;
};

export async function reverseGeocodeBaidu(
  latitude: number,
  longitude: number,
  poiName?: string
): Promise<BaiduReverseGeocodeResult | null> {
  const ak = getBaiduMapServerAk();
  if (!ak) return null;

  const url = new URL("https://api.map.baidu.com/reverse_geocoding/v3/");
  url.searchParams.set("ak", ak);
  url.searchParams.set("output", "json");
  url.searchParams.set("coordtype", "gcj02ll");
  url.searchParams.set("location", `${latitude},${longitude}`);

  const res = await fetch(url.toString(), { cache: "no-store" });
  const body = (await res.json()) as BaiduRegeoResponse;
  if (body.status !== 0 || !body.result) return null;

  const comp = body.result.addressComponent ?? {};
  const province = comp.province?.trim() || "";
  const city = comp.city?.trim() || province;
  const district = comp.district?.trim() || "";
  const street = [comp.street, comp.street_number].filter(Boolean).join("");
  const township = comp.town?.trim() || "";
  let detail = street || township || body.result.formatted_address || "";
  if (poiName?.trim() && !detail.includes(poiName.trim())) {
    detail = detail ? `${detail}${poiName.trim()}` : poiName.trim();
  }
  detail = detail
    .replace(province, "")
    .replace(city, "")
    .replace(district, "")
    .trim();

  return {
    province,
    city,
    district,
    detail,
    formattedAddress: `${province} ${city} ${district} ${detail}`.trim(),
  };
}
