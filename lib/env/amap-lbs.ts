function firstEnv(...names: string[]): string {
  for (const name of names) {
    const v = process.env[name]?.trim();
    if (v) return v;
  }
  return "";
}

/** 高德 Web 服务 Key（服务端 POI 搜索、逆地理） */
export function getAmapWebServiceKey(): string {
  return firstEnv("AMAP_WEBSERVICE_KEY", "VITE_AMAP_WEBSERVICE_KEY", "AMAP_WEB_SERVICE_KEY");
}

/** 高德 Web 端 JS Key（voiceila-web，预留前端地图） */
export function getAmapWebKey(): string {
  return firstEnv("AMAP_WEB_KEY", "NEXT_PUBLIC_AMAP_WEB_KEY", "VITE_AMAP_WEB_KEY");
}

/** 高德 Web 端安全密钥（JS API 签名用，不下发浏览器） */
export function getAmapWebSecret(): string {
  return firstEnv("AMAP_WEB_SECRET", "AMAP_WEB_SECURITY_KEY");
}

/** 高德微信小程序 Key（预留） */
export function getAmapMiniprogramKey(): string {
  return firstEnv("AMAP_MINIPROGRAM_KEY", "AMAP_MP_KEY", "VITE_AMAP_MINIPROGRAM_KEY");
}

export function isAmapConfigured(): boolean {
  return Boolean(getAmapWebServiceKey());
}

export function isAmapJsConfigured(): boolean {
  return Boolean(getAmapWebKey() && getAmapWebSecret());
}
