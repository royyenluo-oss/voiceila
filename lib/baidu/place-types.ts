export type BaiduPlaceResult = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  province?: string;
  city?: string;
  district?: string;
};

type BaiduPoi = {
  uid?: string;
  name?: string;
  address?: string;
  location?: { lat?: number; lng?: number };
  province?: string;
  city?: string;
  area?: string;
};

export function mapBaiduPoi(poi: BaiduPoi): BaiduPlaceResult | null {
  const latitude = poi.location?.lat;
  const longitude = poi.location?.lng;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const region = [poi.province, poi.city, poi.area].filter(Boolean).join("");
  const rawAddress = poi.address?.trim() || region || poi.name || "";
  const address = rawAddress.startsWith(region) ? rawAddress : `${region}${rawAddress}`.trim();
  return {
    id: poi.uid ?? "",
    name: poi.name ?? "",
    address,
    latitude: latitude!,
    longitude: longitude!,
    province: poi.province?.trim(),
    city: poi.city?.trim(),
    district: poi.area?.trim(),
  };
}
