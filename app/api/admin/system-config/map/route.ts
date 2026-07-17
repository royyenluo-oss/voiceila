import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import {
  buildMapConfigPublic,
  getMapPickMode,
  getMapProvider,
  normalizeMapPickMode,
  normalizeMapProvider,
  setMapPickMode,
  setMapProvider,
  type MapPickMode,
  type MapProvider,
} from "@/lib/map/provider";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;
  const pool = getPool();
  const [provider, pickMode] = await Promise.all([getMapProvider(pool), getMapPickMode(pool)]);
  return withAdminActivity(jsonOk({ config: buildMapConfigPublic(provider, pickMode) }));
}

export async function PUT(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;

  let body: { map_provider?: string; map_pick_mode?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const provider = normalizeMapProvider(body.map_provider) as MapProvider;
  const pickMode = normalizeMapPickMode(body.map_pick_mode) as MapPickMode;
  const pool = getPool();
  const cfg = buildMapConfigPublic(provider, pickMode);

  if (provider === "tencent" && !cfg.tencentConfigured) {
    return jsonErr("请先在 .env.local 配置 VITE_TENCENT_LBS_KEY 与 VITE_TENCENT_REFERRER");
  }
  if (provider === "amap" && !cfg.amapConfigured) {
    return jsonErr("请先在 .env.local 配置 AMAP_WEBSERVICE_KEY（及 AMAP_WEB_KEY 等）");
  }
  if (provider === "baidu" && !cfg.baiduConfigured) {
    return jsonErr("请先在 .env.local 配置 BAIDU_MAP_SERVER_AK");
  }
  if (pickMode === "map" && provider === "amap" && !cfg.amapJsConfigured) {
    return jsonErr("地图选点需配置 AMAP_WEB_KEY 与 AMAP_WEB_SECRET（高德 Web 端 JS）");
  }
  if (pickMode === "map" && provider === "baidu" && !cfg.baiduJsConfigured) {
    return jsonErr("地图选点需配置 BAIDU_MAP_JS_AK（百度浏览器端 AK）");
  }

  await setMapProvider(pool, provider);
  await setMapPickMode(pool, pickMode);
  return withAdminActivity(
    jsonOk({
      config: cfg,
      message: `已保存：${cfg.providerLabel} · ${cfg.pickModeLabel}`,
    })
  );
}
