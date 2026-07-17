import { bd09ToGcj02, gcj02ToBd09 } from "@/lib/baidu/coord";

declare global {
  interface Window {
    BMap?: BMapNamespace;
  }
}

type BMapNamespace = {
  Map: new (container: HTMLElement, opts?: Record<string, unknown>) => BMapMap;
  Point: new (lng: number, lat: number) => BMapPoint;
};

type BMapPoint = {
  lng: number;
  lat: number;
};

type BMapMap = {
  centerAndZoom: (point: BMapPoint, zoom: number) => void;
  enableScrollWheelZoom: (enable: boolean) => void;
  addEventListener: (event: string, handler: () => void) => void;
  removeEventListener: (event: string, handler: () => void) => void;
  getCenter: () => BMapPoint;
  panTo: (point: BMapPoint) => void;
};

export type BaiduMapHandle = {
  setCenter: (lat: number, lng: number) => void;
  destroy: () => void;
};

const SCRIPT_ID = "voiceila-baidu-map-js";

let loadPromise: Promise<void> | null = null;

/** 百度 JS API 必须用 callback 参数加载，动态 append script 时 document.write 会失效 */
function loadBaiduMapApi(ak: string): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("百度地图仅支持浏览器环境"));
  }
  if (window.BMap?.Map) return Promise.resolve();
  if (loadPromise) return loadPromise;

  loadPromise = new Promise<void>((resolve, reject) => {
    const cb = `__voiceilaBMapInit_${Date.now()}`;
    const timeout = window.setTimeout(() => {
      cleanup();
      if (window.BMap?.Map) resolve();
      else reject(new Error("百度地图 JS 加载超时"));
    }, 20_000);

    function cleanup() {
      window.clearTimeout(timeout);
      delete (window as unknown as Record<string, unknown>)[cb];
    }

    (window as unknown as Record<string, unknown>)[cb] = () => {
      cleanup();
      if (window.BMap?.Map) resolve();
      else reject(new Error("百度地图 JS 未就绪"));
    };

    document.getElementById(SCRIPT_ID)?.remove();

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.async = true;
    script.src = `https://api.map.baidu.com/api?v=3.0&ak=${encodeURIComponent(ak)}&callback=${cb}`;
    script.onerror = () => {
      cleanup();
      loadPromise = null;
      reject(new Error("百度地图 JS 加载失败，请检查 AK 与授权域名"));
    };
    document.head.appendChild(script);
  }).catch((err) => {
    loadPromise = null;
    throw err;
  });

  return loadPromise;
}

function waitForLayout(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

export async function createBaiduMap(opts: {
  ak: string;
  container: HTMLElement;
  /** GCJ02 */
  center: { lat: number; lng: number };
  /** GCJ02 */
  onMoveEnd: (center: { lat: number; lng: number }) => void;
}): Promise<BaiduMapHandle> {
  await loadBaiduMapApi(opts.ak);
  await waitForLayout();

  if (!window.BMap?.Map) throw new Error("百度地图 JS 未就绪");

  const BMap = window.BMap;
  const bdCenter = gcj02ToBd09(opts.center.lng, opts.center.lat);
  const map = new BMap.Map(opts.container, { enableMapClick: false });
  map.centerAndZoom(new BMap.Point(bdCenter.lng, bdCenter.lat), 16);
  map.enableScrollWheelZoom(true);

  const handler = () => {
    const c = map.getCenter();
    const gcj = bd09ToGcj02(c.lng, c.lat);
    opts.onMoveEnd({ lat: gcj.lat, lng: gcj.lng });
  };
  map.addEventListener("moveend", handler);

  return {
    setCenter(lat: number, lng: number) {
      const bd = gcj02ToBd09(lng, lat);
      map.panTo(new BMap.Point(bd.lng, bd.lat));
    },
    destroy() {
      map.removeEventListener("moveend", handler);
      opts.container.replaceChildren();
    },
  };
}
