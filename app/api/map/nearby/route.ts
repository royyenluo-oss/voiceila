import { NextRequest } from "next/server";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { searchAmapAround } from "@/lib/amap/place-around";
import { reverseGeocodeAmap } from "@/lib/amap/reverse-geocode";
import { searchBaiduAround } from "@/lib/baidu/place-around";
import { reverseGeocodeBaidu } from "@/lib/baidu/reverse-geocode";
import { getMapProvider } from "@/lib/map/provider";
import { getPool } from "@/lib/db/pool";
import { searchTencentNearby } from "@/lib/tencent/nearby-places";
import { reverseGeocodeTencent } from "@/lib/tencent/reverse-geocode";
import { getTencentLbsSiteHost } from "@/lib/env/tencent-lbs";

const DEFAULT_CITY = "上海";

/** 定位后加载当前位置 + 周边 POI 列表 */
export async function GET(req: NextRequest) {
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return jsonErr("缺少有效 lat/lng");
  }

  const provider = await getMapProvider(getPool());

  if (provider === "amap") {
    const regeo = await reverseGeocodeAmap(lat, lng);
    const city = regeo?.city || regeo?.province || DEFAULT_CITY;
    const around = await searchAmapAround({ latitude: lat, longitude: lng });

    const current = regeo
      ? {
          id: "current",
          name: "当前位置",
          address: regeo.formattedAddress,
          latitude: lat,
          longitude: lng,
          province: regeo.province,
          city: regeo.city,
          district: regeo.district,
        }
      : null;

    return jsonOk({
      provider,
      city,
      lat,
      lng,
      current,
      nearby: around.results,
      message: around.status !== 0 ? around.message : undefined,
    });
  }

  if (provider === "baidu") {
    const regeo = await reverseGeocodeBaidu(lat, lng);
    const city = regeo?.city || regeo?.province || DEFAULT_CITY;
    const around = await searchBaiduAround({ latitude: lat, longitude: lng });

    const current = regeo
      ? {
          id: "current",
          name: "当前位置",
          address: regeo.formattedAddress,
          latitude: lat,
          longitude: lng,
          province: regeo.province,
          city: regeo.city,
          district: regeo.district,
        }
      : null;

    return jsonOk({
      provider,
      city,
      lat,
      lng,
      current,
      nearby: around.results,
      message: around.status !== 0 ? around.message : undefined,
    });
  }

  const regeo = await reverseGeocodeTencent(lat, lng, req);
  const city = regeo?.city || regeo?.province || DEFAULT_CITY;
  const siteHost = getTencentLbsSiteHost(req);
  const around = await searchTencentNearby({ latitude: lat, longitude: lng, siteHost });

  const current = regeo
    ? {
        id: "current",
        name: "当前位置",
        address: regeo.formattedAddress,
        latitude: lat,
        longitude: lng,
        province: regeo.province,
        city: regeo.city,
        district: regeo.district,
      }
    : null;

  return jsonOk({
    provider,
    city,
    lat,
    lng,
    current,
    nearby: around.results,
    message: around.status !== 0 ? around.message : undefined,
  });
}
