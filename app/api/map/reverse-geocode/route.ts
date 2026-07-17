import { NextRequest } from "next/server";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { reverseGeocodeAmap } from "@/lib/amap/reverse-geocode";
import { reverseGeocodeBaidu } from "@/lib/baidu/reverse-geocode";
import { getMapProvider } from "@/lib/map/provider";
import { getPool } from "@/lib/db/pool";
import { reverseGeocodeTencent } from "@/lib/tencent/reverse-geocode";

/** 按管理后台所选地图品牌逆地址解析 */
export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  const poiName = req.nextUrl.searchParams.get("poiName")?.trim() || undefined;

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return jsonErr("缺少有效 lat/lng");
  }

  const provider = await getMapProvider(getPool());

  if (provider === "amap") {
    const result = await reverseGeocodeAmap(lat, lng, poiName);
    if (!result) return jsonErr("逆地址解析失败", 502);
    return jsonOk({ provider, ...result });
  }

  if (provider === "baidu") {
    const result = await reverseGeocodeBaidu(lat, lng, poiName);
    if (!result) return jsonErr("逆地址解析失败", 502);
    return jsonOk({ provider, ...result });
  }

  const result = await reverseGeocodeTencent(lat, lng, req, poiName);
  if (!result) return jsonErr("逆地址解析失败", 502);
  return jsonOk({ provider, ...result });
}
