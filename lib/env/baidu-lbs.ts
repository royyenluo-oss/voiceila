function firstEnv(...names: string[]): string {
  for (const name of names) {
    const v = process.env[name]?.trim();
    if (v) return v;
  }
  return "";
}

/** 百度地图 Web 服务 Key（服务端 POI 搜索、逆地理） */
export function getBaiduMapServerAk(): string {
  return firstEnv(
    "BAIDU_MAP_SERVER_AK",
    "BAIDU_LBS_SERVER_AK",
    "BAIDU_MAP_WEBSERVICE_KEY"
  );
}

/** 百度地图 JS API Key（浏览器端地图） */
export function getBaiduMapJsAk(): string {
  return firstEnv(
    "BAIDU_MAP_JS_AK",
    "BAIDU_LBS_JS_AK",
    "NEXT_PUBLIC_BAIDU_MAP_JS_AK",
    "VITE_BAIDU_MAP_JS_AK"
  );
}

export function isBaiduConfigured(): boolean {
  return Boolean(getBaiduMapServerAk());
}

export function isBaiduJsConfigured(): boolean {
  return Boolean(getBaiduMapJsAk());
}
