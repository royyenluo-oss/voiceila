import type { RawPickPayload } from "@/lib/onboarding/pick-session";

/** 解析小程序回写到 web-view 的 ?mp_loc= 参数 */
export function parseMpLocQueryParam(raw: string | null | undefined): RawPickPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw)) as RawPickPayload & { pickId?: string };
    const latitude = Number(parsed.latitude);
    const longitude = Number(parsed.longitude);
    const address = typeof parsed.address === "string" ? parsed.address.trim() : "";
    if (!address || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
    return {
      poiName: (typeof parsed.poiName === "string" && parsed.poiName.trim()) || address,
      address,
      latitude,
      longitude,
      province: typeof parsed.province === "string" ? parsed.province : undefined,
      city: typeof parsed.city === "string" ? parsed.city : undefined,
      district: typeof parsed.district === "string" ? parsed.district : undefined,
    };
  } catch {
    return null;
  }
}
