import { NextRequest } from "next/server";
import { jsonOk } from "@/lib/api/json-error";
import {
  getMapConfigPublic,
  getMapPickMode,
  getMapProvider,
} from "@/lib/map/provider";
import { getPool } from "@/lib/db/pool";
import {
  getTencentLbsSdkKey,
  getTencentLbsSdkReferer,
  getTencentLbsSiteHost,
} from "@/lib/env/tencent-lbs";
import { getAmapWebKey, getAmapWebSecret } from "@/lib/env/amap-lbs";
import { getBaiduMapJsAk } from "@/lib/env/baidu-lbs";

/** 商户端选点：地图品牌 + 选点模式 + 前端所需公开参数 */
export async function GET(req: NextRequest) {
  const pool = getPool();
  const [provider, pickMode, base] = await Promise.all([
    getMapProvider(pool),
    getMapPickMode(pool),
    getMapConfigPublic(pool),
  ]);
  const siteHost = getTencentLbsSiteHost(req);

  if (provider === "amap") {
    return jsonOk({
      ...base,
      configured: base.amapConfigured,
      siteHost,
      useInternalPicker: true,
      amapWebKey: getAmapWebKey(),
      amapWebSecret: getAmapWebSecret(),
    });
  }

  if (provider === "baidu") {
    return jsonOk({
      ...base,
      configured: base.baiduConfigured,
      siteHost,
      useInternalPicker: true,
      baiduJsAk: getBaiduMapJsAk(),
    });
  }

  const key = getTencentLbsSdkKey();
  const referer = getTencentLbsSdkReferer();
  return jsonOk({
    ...base,
    configured: base.tencentConfigured,
    key,
    referer,
    siteHost,
    useInternalPicker: pickMode === "list",
    hint:
      pickMode === "map"
        ? "腾讯地图选点：站内地图拖动 + 下方列表"
        : "腾讯：列表搜索选点",
  });
}
