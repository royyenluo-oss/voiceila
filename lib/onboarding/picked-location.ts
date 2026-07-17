export type PickedLocation = {
  poiName: string;
  address: string;
  latitude: number;
  longitude: number;
  province?: string;
  city?: string;
  district?: string;
  detail?: string;
};

export function formatRegionLabel(loc: PickedLocation | null): string {
  if (!loc?.province || !loc?.city || !loc?.district) return "";
  return `${loc.province} ${loc.city} ${loc.district}`;
}

export function buildFullAddress(
  loc: Pick<PickedLocation, "province" | "city" | "district">,
  detailAddress: string
): string {
  const detail = detailAddress.trim();
  if (loc.province && loc.city && loc.district) {
    return `${loc.province} ${loc.city} ${loc.district} ${detail}`.trim();
  }
  return detail;
}
