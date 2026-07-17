"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { parseJsonResponse } from "@/lib/api/safe-json";
import { createAmapMap } from "@/lib/amap/load-amap";
import { createBaiduMap } from "@/lib/baidu/load-baidu-map";
import type { MapProvider } from "@/lib/map/provider";
import { DEFAULT_CITY, DEFAULT_COORD, DEFAULT_PICK_LOCATE_HINT, getDefaultPickCoord, resolvePickLocationCoord } from "@/lib/onboarding/pick-location-geo";
import type { PlacePickResult } from "@/lib/onboarding/place-pick-types";
import { CITY_OPTIONS } from "@/lib/onboarding/place-pick-types";
import {
  buildLocPickerIframeUrl,
  isLocPickerMessageOrigin,
  parseLocPickerMessage,
  sanitizeLocPickerCoord,
} from "@/lib/tencent/locpicker";

type InteractiveMapHandle = {
  setCenter: (lat: number, lng: number) => void;
  destroy: () => void;
};

type MapLbsConfig = {
  provider?: MapProvider;
  key?: string;
  referer?: string;
  amapWebKey?: string;
  amapWebSecret?: string;
  baiduJsAk?: string;
  configured?: boolean;
};

type Props = {
  returnTo: string;
  onSelect: (place: PlacePickResult) => void;
  onCancel: () => void;
};

export function MapPickPanel({ onSelect, onCancel }: Props) {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapHandleRef = useRef<InteractiveMapHandle | null>(null);
  const moveTimerRef = useRef<number | null>(null);

  const [cfg, setCfg] = useState<MapLbsConfig | null>(null);
  const [keyword, setKeyword] = useState("");
  const [city, setCity] = useState(DEFAULT_CITY);
  const [coord, setCoord] = useState<{ lat: number; lng: number } | null>(null);
  const [located, setLocated] = useState(false);
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [mapError, setMapError] = useState("");
  const [locateHint, setLocateHint] = useState("");
  const [results, setResults] = useState<PlacePickResult[]>([]);
  const [mode, setMode] = useState<"nearby" | "search">("nearby");
  const [showCityPicker, setShowCityPicker] = useState(false);
  const [iframeUrl, setIframeUrl] = useState("");

  const loadNearby = useCallback(async (lat: number, lng: number) => {
    setLoading(true);
    setError("");
    setMode("nearby");
    try {
      const params = new URLSearchParams({ lat: String(lat), lng: String(lng) });
      const res = await fetch(`/api/map/nearby?${params.toString()}`);
      const data = await parseJsonResponse<{
        city?: string;
        current?: PlacePickResult | null;
        nearby?: PlacePickResult[];
        error?: string;
        message?: string;
      }>(res);

      if (!res.ok && data.error) {
        setError(data.error);
        setResults([]);
        return;
      }
      if (data.city) setCity(data.city);

      const list: PlacePickResult[] = [];
      if (data.current) list.push(data.current);
      for (const item of data.nearby ?? []) {
        if (!list.some((x) => x.id === item.id && x.name === item.name)) list.push(item);
      }
      setResults(list);
      if (!list.length) {
        setError(data.message ?? "附近暂无地点，可搜索或拖动地图后重试");
      }
    } catch {
      setError("加载附近地点失败");
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const doSearch = useCallback(
    async (q: string, searchCity = city) => {
      const trimmed = q.trim();
      if (!trimmed) return;
      setLoading(true);
      setError("");
      setMode("search");
      setResults([]);
      try {
        const params = new URLSearchParams({ keyword: trimmed, region: searchCity });
        if (coord) {
          params.set("lat", String(coord.lat));
          params.set("lng", String(coord.lng));
        }
        const res = await fetch(`/api/map/place-search?${params.toString()}`);
        const data = await parseJsonResponse<{
          status?: number;
          message?: string;
          results?: PlacePickResult[];
          error?: string;
        }>(res);
        if (!res.ok && data.error) {
          setError(data.error);
          return;
        }
        if (data.status !== 0) {
          setError(data.message ?? "搜索失败");
          return;
        }
        const list = data.results ?? [];
        setResults(list);
        if (!list.length) setError("未找到相关地点，请换关键词或切换城市");
      } catch {
        setError("网络错误，请稍后重试");
      } finally {
        setLoading(false);
      }
    },
    [city, coord]
  );

  const scheduleNearby = useCallback(
    (lat: number, lng: number) => {
      setCoord({ lat, lng });
      if (moveTimerRef.current) window.clearTimeout(moveTimerRef.current);
      moveTimerRef.current = window.setTimeout(() => {
        void loadNearby(lat, lng);
      }, 350);
    },
    [loadNearby]
  );

  useEffect(() => {
    void fetch("/api/config/map-lbs")
      .then((r) => r.json())
      .then((j: MapLbsConfig) => setCfg(j))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    void (async () => {
      const resolved = getDefaultPickCoord();
      setLocated(resolved.located);
      setCoord({ lat: resolved.latitude, lng: resolved.longitude });
      setCity(DEFAULT_CITY);
      setLocateHint(DEFAULT_PICK_LOCATE_HINT);
      await loadNearby(resolved.latitude, resolved.longitude);
    })();
  }, [loadNearby]);

  useEffect(() => {
    if (!cfg || cfg.provider !== "tencent" || !cfg.key || !cfg.referer || !coord) return;
    const sanitized = sanitizeLocPickerCoord({
      latitude: coord.lat,
      longitude: coord.lng,
      coordtype: 5,
    });
    setIframeUrl(
      buildLocPickerIframeUrl({
        key: cfg.key,
        referer: cfg.referer,
        coord: sanitized?.coord ?? { latitude: coord.lat, longitude: coord.lng, coordtype: 5 },
        search: "1",
      })
    );
  }, [cfg, coord]);

  useEffect(() => {
    if (cfg?.provider !== "amap" || !cfg.amapWebKey || !cfg.amapWebSecret || !coord) return;
    const el = mapContainerRef.current;
    if (!el || mapHandleRef.current) return;

    let cancelled = false;
    setMapError("");
    void (async () => {
      try {
        const handle = await createAmapMap({
          key: cfg.amapWebKey!,
          securityCode: cfg.amapWebSecret!,
          container: el,
          center: coord,
          onMoveEnd: (c) => scheduleNearby(c.lat, c.lng),
        });
        if (cancelled) {
          handle.destroy();
          return;
        }
        mapHandleRef.current = handle;
      } catch (e) {
        setMapError(e instanceof Error ? e.message : "高德地图加载失败");
      }
    })();

    return () => {
      cancelled = true;
      mapHandleRef.current?.destroy();
      mapHandleRef.current = null;
    };
  }, [cfg?.provider, cfg?.amapWebKey, cfg?.amapWebSecret, coord, scheduleNearby]);

  useEffect(() => {
    if (cfg?.provider !== "baidu" || !cfg.baiduJsAk || !coord) return;
    const el = mapContainerRef.current;
    if (!el || mapHandleRef.current) return;

    let cancelled = false;
    setMapError("");
    void (async () => {
      try {
        const handle = await createBaiduMap({
          ak: cfg.baiduJsAk!,
          container: el,
          center: coord,
          onMoveEnd: (c) => scheduleNearby(c.lat, c.lng),
        });
        if (cancelled) {
          handle.destroy();
          return;
        }
        mapHandleRef.current = handle;
      } catch (e) {
        setMapError(e instanceof Error ? e.message : "百度地图加载失败");
      }
    })();

    return () => {
      cancelled = true;
      mapHandleRef.current?.destroy();
      mapHandleRef.current = null;
    };
  }, [cfg?.provider, cfg?.baiduJsAk, coord, scheduleNearby]);

  useEffect(() => {
    if (cfg?.provider !== "tencent") return;
    const onMessage = (event: MessageEvent) => {
      if (!isLocPickerMessageOrigin(event.origin)) return;
      const msg = parseLocPickerMessage(event.data);
      if (msg?.module !== "locationPicker" || !msg.latlng) return;
      const lat = msg.latlng.lat;
      const lng = msg.latlng.lng;
      scheduleNearby(lat, lng);
      if (msg.poiname || msg.poiaddress) {
        onSelect({
          id: "locpicker",
          name: msg.poiname || "地图选点",
          address: [msg.cityname, msg.poiaddress].filter(Boolean).join("") || msg.poiname || "",
          latitude: lat,
          longitude: lng,
        });
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [cfg?.provider, onSelect, scheduleNearby]);

  async function handleRelocate() {
    setLocating(true);
    setLocateHint("");
    const resolved = await resolvePickLocationCoord({ userInitiated: true });
    setLocated(resolved.located);
    setCoord({ lat: resolved.latitude, lng: resolved.longitude });
    if (!resolved.located) {
      setCity(DEFAULT_CITY);
      setLocateHint(resolved.error?.message ?? "定位失败，请允许定位权限后重试");
    } else {
      setLocateHint(resolved.source === "wechat" ? "已通过微信定位" : "已通过浏览器定位");
    }
    setLocating(false);
    mapHandleRef.current?.setCenter(resolved.latitude, resolved.longitude);
    await loadNearby(resolved.latitude, resolved.longitude);
  }

  const statusText = locating
    ? "正在定位…"
    : located
      ? `已定位 · ${city}`
      : `暂未定位 · 默认 ${DEFAULT_CITY}`;

  return (
    <>
      <h1 className="onboarding-title">选择地址</h1>
      <p className="onboarding-sub">{statusText}</p>
      {locateHint ? (
        <p className="onboarding-sub" style={{ marginTop: 6, color: located ? "#059669" : "#b45309" }}>
          {locateHint}
        </p>
      ) : null}

      <form
        className="onboarding-field"
        style={{ marginTop: "0.75rem" }}
        onSubmit={(e) => {
          e.preventDefault();
          void doSearch(keyword);
        }}
      >
        <div className="onboarding-address-row">
          <input
            className="onboarding-input"
            placeholder="搜索地点名称或地址"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <button type="submit" className="onboarding-locate-btn" disabled={loading || !keyword.trim()}>
            {loading && mode === "search" ? "…" : "搜索"}
          </button>
        </div>
      </form>

      <div className="onboarding-address-row" style={{ marginTop: "0.5rem" }}>
        <button
          type="button"
          className="onboarding-locate-btn"
          onClick={() => void handleRelocate()}
          disabled={locating}
        >
          {locating ? "定位中…" : "重新定位"}
        </button>
        <button
          type="button"
          className="onboarding-link-btn"
          style={{ marginLeft: "auto" }}
          onClick={() => setShowCityPicker((v) => !v)}
        >
          城市：{city}
        </button>
      </div>

      {showCityPicker ? (
        <div className="onboarding-field" style={{ marginTop: "0.5rem" }}>
          <select
            className="onboarding-select"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              setShowCityPicker(false);
              if (mode === "search" && keyword.trim()) void doSearch(keyword, e.target.value);
            }}
          >
            {CITY_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <div style={{ marginTop: "0.75rem", position: "relative" }}>
        {cfg?.provider === "tencent" && iframeUrl ? (
          <iframe
            title="腾讯地图选点"
            src={iframeUrl}
            style={{ width: "100%", height: 280, border: "1px solid #e5e7eb", borderRadius: 12 }}
            allow="geolocation"
          />
        ) : null}
        {cfg?.provider === "amap" || cfg?.provider === "baidu" ? (
          <div
            key={cfg.provider}
            style={{ position: "relative", height: 280, borderRadius: 12, overflow: "hidden", background: "#e5e7eb" }}
          >
            <div
              ref={mapContainerRef}
              style={{ width: "100%", height: "100%", touchAction: "none" }}
            />
            <div
              aria-hidden
              style={{
                position: "absolute",
                left: "50%",
                top: "50%",
                width: 28,
                height: 36,
                marginLeft: -14,
                marginTop: -36,
                pointerEvents: "none",
                background:
                  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 36'%3E%3Cpath fill='%23ff6b00' d='M12 0C5.4 0 0 5.4 0 12c0 9 12 24 12 24s12-15 12-24C24 5.4 18.6 0 12 0z'/%3E%3Ccircle cx='12' cy='12' r='5' fill='white'/%3E%3C/svg%3E\") center/contain no-repeat",
              }}
            />
          </div>
        ) : null}
        {!cfg ? (
          <p className="onboarding-sub" style={{ padding: "2rem 0", textAlign: "center" }}>
            地图加载中…
          </p>
        ) : null}
        <p className="onboarding-sub" style={{ marginTop: 6 }}>
          {cfg?.provider === "amap" || cfg?.provider === "baidu"
            ? "拖动地图，中心标记对准位置，下方列表会自动更新"
            : "在地图中移动并点「确定」，或从下方列表选择"}
        </p>
      </div>

      {mapError ? <p className="onboarding-error">{mapError}</p> : null}
      {error ? <p className="onboarding-error">{error}</p> : null}
      {!error && results.length > 0 ? (
        <p className="onboarding-sub" style={{ marginTop: "0.75rem" }}>
          {mode === "nearby" ? `附近 ${results.length} 个地点` : `搜索 ${results.length} 条结果`}，点击选择
        </p>
      ) : null}

      {loading && mode === "nearby" && !results.length ? (
        <p className="onboarding-sub" style={{ marginTop: "0.75rem" }}>
          正在加载附近地点…
        </p>
      ) : null}

      <ul className="onboarding-invite-list" style={{ marginTop: "0.5rem" }}>
        {results.map((place) => (
          <li key={place.id || `${place.name}-${place.latitude}-${place.longitude}`}>
            <button type="button" className="onboarding-invite-item" onClick={() => onSelect(place)}>
              <p className="onboarding-invite-item__name">{place.name}</p>
              {place.address ? <p className="onboarding-invite-item__meta">{place.address}</p> : null}
            </button>
          </li>
        ))}
      </ul>

      <button type="button" className="onboarding-link-btn" onClick={onCancel}>
        取消返回
      </button>
    </>
  );
}
