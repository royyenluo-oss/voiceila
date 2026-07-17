import { NextRequest } from "next/server";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { reverseGeocodeTencent } from "@/lib/tencent/reverse-geocode";

export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  const poiName = req.nextUrl.searchParams.get("poiName")?.trim() || undefined;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return jsonErr("缺少有效 lat/lng");
  }

  const result = await reverseGeocodeTencent(lat, lng, req, poiName);
  if (!result) return jsonErr("逆地址解析失败", 502);
  return jsonOk(result);
}
