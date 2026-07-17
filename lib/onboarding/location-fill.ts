import {
  parseEmbeddedChinaAddress,
  parseSpaceSeparatedAddress,
  resolveRegionTriple,
} from "@/lib/china-region";
import type { PickedLocation } from "@/lib/onboarding/picked-location";
import { buildFullAddress } from "@/lib/onboarding/picked-location";

export { formatRegionLabel, buildFullAddress } from "@/lib/onboarding/picked-location";
export type { PickedLocation } from "@/lib/onboarding/picked-location";

function applyResolvedRegion(
  payload: {
    poiName: string;
    address: string;
    latitude: number;
    longitude: number;
    province?: string;
    city?: string;
    district?: string;
  },
  province: string,
  city: string,
  district: string,
  detail: string
): PickedLocation {
  const resolved =
    resolveRegionTriple(province, city, district) ?? { province, city, district };
  const detailText = detail.trim() || payload.poiName?.trim() || payload.address.trim();
  return {
    poiName: payload.poiName?.trim() || detailText,
    address: buildFullAddress(resolved, detailText),
    latitude: payload.latitude,
    longitude: payload.longitude,
    province: resolved.province,
    city: resolved.city,
    district: resolved.district,
    detail: detailText,
  };
}

/** 选点结果 → 结构化省市区 + 详细地址（优先解析完整地址 / 逆地理） */
export async function enrichPickedLocation(payload: {
  poiName: string;
  address: string;
  latitude: number;
  longitude: number;
  province?: string;
  city?: string;
  district?: string;
}): Promise<PickedLocation> {
  const hasCoord =
    Number.isFinite(payload.latitude) &&
    Number.isFinite(payload.longitude) &&
    !(Math.abs(payload.latitude) < 1e-6 && Math.abs(payload.longitude) < 1e-6);

  const embedded = parseEmbeddedChinaAddress(payload.address);
  if (embedded.matched) {
    const streetDetail = embedded.detail || "";
    const poi = payload.poiName?.trim();
    const detail =
      poi && poi !== "当前位置" && poi !== payload.address && poi !== streetDetail
        ? poi
        : streetDetail || poi || payload.address.trim();
    return applyResolvedRegion(
      payload,
      embedded.province,
      embedded.city,
      embedded.district,
      detail
    );
  }

  if (hasCoord) {
    try {
      const params = new URLSearchParams({
        lat: String(payload.latitude),
        lng: String(payload.longitude),
      });
      if (payload.poiName) params.set("poiName", payload.poiName);
      const res = await fetch(`/api/map/reverse-geocode?${params.toString()}`);
      const data = (await res.json()) as {
        ok?: boolean;
        province?: string;
        city?: string;
        district?: string;
        detail?: string;
        formattedAddress?: string;
      };
      if (res.ok && data.province && data.city && data.district) {
        const detail = data.detail?.trim() || payload.poiName || payload.address;
        return applyResolvedRegion(payload, data.province, data.city, data.district, detail);
      }
    } catch {
      /* fallback below */
    }
  }

  if (payload.province && payload.city && payload.district) {
    const fromFields = resolveRegionTriple(payload.province, payload.city, payload.district);
    if (fromFields) {
      const detail =
        payload.poiName?.trim() && payload.poiName !== "当前位置"
          ? payload.poiName.trim()
          : payload.address.trim();
      return applyResolvedRegion(
        payload,
        fromFields.province,
        fromFields.city,
        fromFields.district,
        detail
      );
    }
  }

  const parsed = parseSpaceSeparatedAddress(payload.address);
  if (parsed.matched) {
    return applyResolvedRegion(
      payload,
      parsed.province,
      parsed.city,
      parsed.district,
      parsed.detail || payload.poiName || payload.address
    );
  }

  return {
    poiName: payload.poiName?.trim() || payload.address,
    address: payload.address,
    latitude: payload.latitude,
    longitude: payload.longitude,
    detail: payload.poiName?.trim() || payload.address,
  };
}
