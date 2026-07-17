import { getAmapWebServiceKey } from "@/lib/env/amap-lbs";

type AmapRegeoResponse = {
  status?: string;
  info?: string;
  regeocode?: {
    formatted_address?: string;
    addressComponent?: {
      province?: string;
      city?: string | string[];
      district?: string;
      township?: string;
      streetNumber?: { street?: string; number?: string };
    };
  };
};

export type AmapReverseGeocodeResult = {
  province: string;
  city: string;
  district: string;
  detail: string;
  formattedAddress: string;
};

function pickCity(city: string | string[] | undefined, province: string): string {
  if (Array.isArray(city)) return city[0]?.trim() || province;
  const c = city?.trim();
  if (!c || c === "[]") return province;
  return c;
}

export async function reverseGeocodeAmap(
  latitude: number,
  longitude: number,
  poiName?: string
): Promise<AmapReverseGeocodeResult | null> {
  const key = getAmapWebServiceKey();
  if (!key) return null;

  const url = new URL("https://restapi.amap.com/v3/geocode/regeo");
  url.searchParams.set("key", key);
  url.searchParams.set("location", `${longitude},${latitude}`);
  url.searchParams.set("extensions", "base");

  const res = await fetch(url.toString(), { cache: "no-store" });
  const body = (await res.json()) as AmapRegeoResponse;
  if (body.status !== "1" || !body.regeocode) return null;

  const comp = body.regeocode.addressComponent ?? {};
  const province = comp.province?.trim() || "";
  const city = pickCity(comp.city, province);
  const district = comp.district?.trim() || "";
  const street = [comp.streetNumber?.street, comp.streetNumber?.number].filter(Boolean).join("");
  const township = comp.township?.trim() || "";
  let detail = street || township || body.regeocode.formatted_address || "";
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
