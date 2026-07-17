declare global {
  interface Window {
    _AMapSecurityConfig?: { securityJsCode: string };
    AMap?: AMapNamespace;
  }
}

type AMapNamespace = {
  Map: new (container: string | HTMLElement, opts: Record<string, unknown>) => AMapMap;
};

type AMapMap = {
  on: (event: string, handler: () => void) => void;
  off: (event: string, handler: () => void) => void;
  getCenter: () => { lat: number; lng: number };
  setCenter: (center: [number, number]) => void;
  resize: () => void;
  destroy: () => void;
};

export type AmapMapHandle = {
  setCenter: (lat: number, lng: number) => void;
  destroy: () => void;
};

const SCRIPT_ID = "voiceila-amap-js";

let loadPromise: Promise<void> | null = null;

function loadAmapApi(key: string, securityCode: string): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("高德地图仅支持浏览器环境"));
  }
  if (window.AMap?.Map) return Promise.resolve();
  if (loadPromise) return loadPromise;

  window._AMapSecurityConfig = { securityJsCode: securityCode };

  loadPromise = new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      if (window.AMap?.Map) resolve();
      else reject(new Error("高德地图 JS 加载超时"));
    }, 20_000);

    function finish(ok: boolean) {
      window.clearTimeout(timeout);
      if (ok && window.AMap?.Map) resolve();
      else {
        loadPromise = null;
        reject(new Error("高德地图 JS 未就绪"));
      }
    }

    const existing = document.getElementById(SCRIPT_ID);
    if (existing) {
      if (window.AMap?.Map) {
        finish(true);
        return;
      }
      existing.remove();
    }

    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.async = true;
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`;
    script.onload = () => finish(Boolean(window.AMap?.Map));
    script.onerror = () => {
      loadPromise = null;
      reject(new Error("高德地图 JS 加载失败，请检查 Key 与安全密钥"));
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

export async function createAmapMap(opts: {
  key: string;
  securityCode: string;
  container: HTMLElement;
  center: { lat: number; lng: number };
  onMoveEnd: (center: { lat: number; lng: number }) => void;
}): Promise<AmapMapHandle> {
  window._AMapSecurityConfig = { securityJsCode: opts.securityCode };
  await loadAmapApi(opts.key, opts.securityCode);
  await waitForLayout();

  if (!window.AMap?.Map) throw new Error("高德地图 JS 未就绪");

  const map = new window.AMap.Map(opts.container, {
    viewMode: "2D",
    zoom: 16,
    center: [opts.center.lng, opts.center.lat],
    dragEnable: true,
    zoomEnable: true,
    resizeEnable: true,
  });

  window.setTimeout(() => map.resize(), 80);

  const handler = () => {
    const c = map.getCenter();
    opts.onMoveEnd({ lat: c.lat, lng: c.lng });
  };
  map.on("moveend", handler);

  return {
    setCenter(lat: number, lng: number) {
      map.setCenter([lng, lat]);
    },
    destroy() {
      map.off("moveend", handler);
      map.destroy();
    },
  };
}
