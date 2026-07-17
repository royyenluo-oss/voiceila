import type { Pool } from "pg";
import { getPool } from "@/lib/db/pool";
import { getAmapWebKey, getAmapWebSecret, isAmapConfigured, isAmapJsConfigured } from "@/lib/env/amap-lbs";
import { isBaiduConfigured, isBaiduJsConfigured } from "@/lib/env/baidu-lbs";
import { isTencentLbsConfigured } from "@/lib/env/tencent-lbs";

export type MapProvider = "tencent" | "amap" | "baidu";
export type MapPickMode = "map" | "list";

export function normalizeMapProvider(raw: string | null | undefined): MapProvider {
  const v = raw?.trim().toLowerCase();
  if (v === "amap") return "amap";
  if (v === "baidu") return "baidu";
  return "tencent";
}

export function normalizeMapPickMode(raw: string | null | undefined): MapPickMode {
  const v = raw?.trim().toLowerCase();
  return v === "list" ? "list" : "map";
}

export async function getMapProvider(pool?: Pool): Promise<MapProvider> {
  try {
    const p = pool ?? getPool();
    const r = await p.query<{ map_provider: string }>(
      `SELECT map_provider FROM system_config WHERE id = 1 LIMIT 1`
    );
    if (r.rows[0]?.map_provider) {
      return normalizeMapProvider(r.rows[0].map_provider);
    }
  } catch {
    /* 未迁移时回退 env */
  }
  return normalizeMapProvider(process.env.VOICEILA_MAP_PROVIDER);
}

export async function getMapPickMode(pool?: Pool): Promise<MapPickMode> {
  try {
    const p = pool ?? getPool();
    const r = await p.query<{ map_pick_mode: string }>(
      `SELECT map_pick_mode FROM system_config WHERE id = 1 LIMIT 1`
    );
    if (r.rows[0]?.map_pick_mode) {
      return normalizeMapPickMode(r.rows[0].map_pick_mode);
    }
  } catch {
    /* 未迁移 */
  }
  return normalizeMapPickMode(process.env.VOICEILA_MAP_PICK_MODE);
}

export async function setMapProvider(pool: Pool, provider: MapProvider): Promise<void> {
  await pool.query(`UPDATE system_config SET map_provider = $1, updated_at = now() WHERE id = 1`, [
    provider,
  ]);
}

export async function setMapPickMode(pool: Pool, mode: MapPickMode): Promise<void> {
  await pool.query(`UPDATE system_config SET map_pick_mode = $1, updated_at = now() WHERE id = 1`, [
    mode,
  ]);
}

export const MAP_PROVIDER_LABEL: Record<MapProvider, string> = {
  tencent: "腾讯地图",
  amap: "高德地图",
  baidu: "百度地图",
};

export const MAP_PICK_MODE_LABEL: Record<MapPickMode, string> = {
  map: "地图选点",
  list: "列表选点",
};

export type MapConfigPublic = {
  provider: MapProvider;
  providerLabel: string;
  pickMode: MapPickMode;
  pickModeLabel: string;
  tencentConfigured: boolean;
  amapConfigured: boolean;
  amapJsConfigured: boolean;
  baiduConfigured: boolean;
  baiduJsConfigured: boolean;
  envHints: string[];
};

export function buildMapConfigPublic(
  provider: MapProvider,
  pickMode: MapPickMode = "map"
): MapConfigPublic {
  return {
    provider,
    providerLabel: MAP_PROVIDER_LABEL[provider],
    pickMode,
    pickModeLabel: MAP_PICK_MODE_LABEL[pickMode],
    tencentConfigured: isTencentLbsConfigured(),
    amapConfigured: isAmapConfigured(),
    amapJsConfigured: isAmapJsConfigured(),
    baiduConfigured: isBaiduConfigured(),
    baiduJsConfigured: isBaiduJsConfigured(),
    envHints:
      provider === "tencent"
        ? ["VITE_TENCENT_LBS_KEY", "VITE_TENCENT_REFERRER"]
        : provider === "baidu"
          ? ["BAIDU_MAP_SERVER_AK", "BAIDU_MAP_JS_AK"]
          : ["AMAP_WEBSERVICE_KEY", "AMAP_WEB_KEY", "AMAP_WEB_SECRET", "AMAP_MINIPROGRAM_KEY"],
  };
}

export async function getMapConfigPublic(pool?: Pool): Promise<MapConfigPublic> {
  const p = pool ?? getPool();
  const [provider, pickMode] = await Promise.all([getMapProvider(p), getMapPickMode(p)]);
  return buildMapConfigPublic(provider, pickMode);
}
