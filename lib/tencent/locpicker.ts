/**
 * 腾讯地图选点组件 URL 构建
 * @see https://lbs.qq.com/webApi/component/componentGuide/componentPicker
 *
 * 注意：coord 参数的逗号不能被 URL 编码（%2C），否则组件报「传递的经纬度不合法」。
 * 选点页会 302 跳转到 mapapi.qq.com，该域名须加入 Key 的 WebService 白名单。
 */
export const LOC_PICKER_MESSAGE_ORIGINS = new Set([
  "https://apis.map.qq.com",
  "http://apis.map.qq.com",
  "https://mapapi.qq.com",
  "http://mapapi.qq.com",
]);

export function isLocPickerMessageOrigin(origin: string): boolean {
  return LOC_PICKER_MESSAGE_ORIGINS.has(origin);
}

export type LocPickerCoord = { latitude: number; longitude: number };

export type LocPickerCoordInput = LocPickerCoord & {
  /** 1=GPS(WGS84)，5=腾讯/高德/谷歌(GCJ02，默认) */
  coordtype?: 1 | 5;
};

/** 校验并修正经纬度；不合法时返回 null（不传 coord 仍可打开选点页） */
export function sanitizeLocPickerCoord(
  input: LocPickerCoordInput | null | undefined
): { coord: LocPickerCoord; coordtype: 1 | 5 } | null {
  if (!input) return null;

  let lat = Number(input.latitude);
  let lng = Number(input.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  if (Math.abs(lat) > 90 && Math.abs(lng) <= 90) {
    [lat, lng] = [lng, lat];
  } else if (lat >= 70 && lat <= 140 && lng >= 15 && lng <= 56) {
    [lat, lng] = [lng, lat];
  }

  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return null;

  const coordtype = input.coordtype === 1 ? 1 : 5;
  return {
    coord: {
      latitude: Math.round(lat * 1e6) / 1e6,
      longitude: Math.round(lng * 1e6) / 1e6,
    },
    coordtype,
  };
}

type LocPickerBaseOpts = {
  key: string;
  referer: string;
  coord?: LocPickerCoordInput | null;
  search?: "0" | "1";
};

/** 拼接 query；coord 逗号保持字面量，不经过 encodeURIComponent */
function buildLocPickerQuery(opts: LocPickerBaseOpts & { type: "0" | "1"; backurl?: string }): string {
  const parts = [
    `search=${opts.search ?? "1"}`,
    `type=${opts.type}`,
    "policy=1",
    `key=${encodeURIComponent(opts.key.trim())}`,
    `referer=${encodeURIComponent(opts.referer.trim())}`,
  ];
  if (opts.type === "0" && opts.backurl) {
    parts.push(`backurl=${encodeURIComponent(opts.backurl)}`);
  }
  const sanitized = sanitizeLocPickerCoord(opts.coord);
  if (sanitized) {
    parts.push(`coord=${sanitized.coord.latitude},${sanitized.coord.longitude}`);
    parts.push(`coordtype=${sanitized.coordtype}`);
  }
  return parts.join("&");
}

const LOC_PICKER_ENTRY = "https://apis.map.qq.com/tools/locpicker";

export function buildLocPickerIframeUrl(opts: LocPickerBaseOpts): string {
  return `${LOC_PICKER_ENTRY}?${buildLocPickerQuery({ ...opts, type: "1" })}`;
}

/** 整页跳转选点（微信 H5） */
export function buildLocPickerRedirectUrl(opts: LocPickerBaseOpts & { backurl: string }): string {
  return `${LOC_PICKER_ENTRY}?${buildLocPickerQuery({ ...opts, type: "0" })}`;
}

export const LOC_PICKER_RESULT_KEY = "voiceila_locpicker_result";
export const LOC_PICKER_RETURN_KEY = "voiceila_locpicker_return";

export function parseLocPickerRedirectSearch(search: string): PickedLocationPayload | null {
  const sp = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const latng = sp.get("latng") || sp.get("latlng");
  if (!latng) return null;
  const [latRaw, lngRaw] = latng.split(",");
  const latitude = Number(latRaw);
  const longitude = Number(lngRaw);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  const poiName = sp.get("name") || sp.get("poiname") || "";
  const poiaddress = sp.get("addr") || sp.get("poiaddress") || "";
  const cityname = sp.get("city") || sp.get("cityname") || "";
  const address = [cityname, poiaddress].filter(Boolean).join(" ").trim() || poiName;

  return { poiName: poiName || address, address, latitude, longitude };
}

export type PickedLocationPayload = {
  poiName: string;
  address: string;
  latitude: number;
  longitude: number;
};

export type LocPickerMessage = {
  module?: string;
  latlng?: { lat: number; lng: number };
  poiaddress?: string;
  poiname?: string;
  cityname?: string;
};

export function parseLocPickerMessage(data: unknown): LocPickerMessage | null {
  if (!data) return null;
  if (typeof data === "string") {
    try {
      return JSON.parse(data) as LocPickerMessage;
    } catch {
      return null;
    }
  }
  if (typeof data === "object") return data as LocPickerMessage;
  return null;
}
