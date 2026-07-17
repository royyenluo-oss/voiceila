"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { parseJsonResponse } from "@/lib/api/safe-json";
import { MapPickPanel } from "@/components/onboarding/MapPickPanel";
import {
  DEFAULT_CITY,
  DEFAULT_COORD,
  DEFAULT_PICK_LOCATE_HINT,
  getDefaultPickCoord,
  resolvePickLocationCoord,
} from "@/lib/onboarding/pick-location-geo";
import type { PlacePickResult } from "@/lib/onboarding/place-pick-types";
import { CITY_CENTERS, CITY_OPTIONS } from "@/lib/onboarding/place-pick-types";
import { LOC_PICKER_RESULT_KEY, LOC_PICKER_RETURN_KEY } from "@/lib/tencent/locpicker";
import "@/components/onboarding/onboarding.css";

function ListPickPanel({
  returnTo,
  onSelect,
  onCancel,
}: {
  returnTo: string;
  onSelect: (place: PlacePickResult) => void;
  onCancel: () => void;
}) {
  const searchParams = useSearchParams();
  const initRef = useRef(false);

  const [keyword, setKeyword] = useState("");
  const [city, setCity] = useState(DEFAULT_CITY);
  const [coord, setCoord] = useState<{ lat: number; lng: number } | null>(null);
  const [located, setLocated] = useState(false);
  const [locating, setLocating] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [locateHint, setLocateHint] = useState("");
  const [results, setResults] = useState<PlacePickResult[]>([]);
  const [showCityPicker, setShowCityPicker] = useState(false);
  const [mode, setMode] = useState<"nearby" | "search">("nearby");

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
      if (!list.length) setError(data.message ?? "附近暂无推荐地点，可搜索关键词或切换城市");
    } catch {
      setError("加载附近地点失败，请搜索关键词或切换城市");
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
          setError(data.message ?? `搜索失败 (status ${data.status ?? "?"})`);
          return;
        }
        const list = data.results ?? [];
        setResults(list);
        if (!list.length) setError("未找到相关地点，请换关键词或切换城市后重试");
      } catch {
        setError("网络错误，请稍后重试");
      } finally {
        setLoading(false);
      }
    },
    [city, coord]
  );

  useEffect(() => {
    if (initRef.current) return;
    initRef.current = true;

    void (async () => {
      const preset = searchParams.get("q");
      if (preset) {
        setKeyword(preset);
        setLocated(false);
        setCity(DEFAULT_CITY);
        setCoord({ lat: DEFAULT_COORD.latitude, lng: DEFAULT_COORD.longitude });
        void doSearch(preset, DEFAULT_CITY);
        return;
      }

      const resolved = getDefaultPickCoord();
      setLocated(resolved.located);
      setCoord({ lat: resolved.latitude, lng: resolved.longitude });
      setCity(DEFAULT_CITY);
      setLocateHint(DEFAULT_PICK_LOCATE_HINT);
      await loadNearby(resolved.latitude, resolved.longitude);
    })();
  }, [searchParams, doSearch, loadNearby]);

  async function handleRelocate() {
    setLocating(true);
    setError("");
    setLocateHint("");
    const resolved = await resolvePickLocationCoord({ userInitiated: true });
    setLocated(resolved.located);
    setCoord({ lat: resolved.latitude, lng: resolved.longitude });
    if (!resolved.located) {
      setCity(DEFAULT_CITY);
      setLocateHint(
        resolved.error?.message ??
          "定位失败，已显示默认城市附近。请允许浏览器/微信定位权限后再次点击「重新定位」"
      );
    } else {
      setLocateHint(
        resolved.source === "wechat" ? "已通过微信定位获取当前位置" : "已通过浏览器定位获取当前位置"
      );
    }
    setLocating(false);
    await loadNearby(resolved.latitude, resolved.longitude);
  }

  async function handleCityChange(nextCity: string) {
    setCity(nextCity);
    setShowCityPicker(false);
    if (mode === "search" && keyword.trim()) {
      await doSearch(keyword, nextCity);
      return;
    }
    if (!located) {
      const center = CITY_CENTERS[nextCity] ?? CITY_CENTERS[DEFAULT_CITY];
      setCoord({ lat: center.lat, lng: center.lng });
      await loadNearby(center.lat, center.lng);
    }
  }

  const statusText = locating
    ? "正在定位…"
    : located
      ? `已定位 · ${city}`
      : `暂未获取定位 · 默认 ${DEFAULT_CITY}`;

  return (
    <>
      <h1 className="onboarding-title">选择地址</h1>
      <p className="onboarding-sub">{statusText}</p>
      {locateHint ? (
        <p className="onboarding-sub" style={{ marginTop: 6, color: located ? "#059669" : "#b45309" }}>
          {locateHint}
        </p>
      ) : null}

      <div className="onboarding-address-row" style={{ marginTop: "0.75rem" }}>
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
            onChange={(e) => void handleCityChange(e.target.value)}
          >
            {CITY_OPTIONS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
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

      {error ? <p className="onboarding-error">{error}</p> : null}
      {!error && results.length > 0 ? (
        <p className="onboarding-sub" style={{ marginTop: "0.75rem" }}>
          {mode === "nearby" ? `附近 ${results.length} 个地点，点击选择` : `共 ${results.length} 条结果，点击选择`}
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

function PickLocationInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pickMode, setPickMode] = useState<"map" | "list">("map");
  const [cfgReady, setCfgReady] = useState(false);

  const returnTo = searchParams.get("return") || "/onboarding/register";

  useEffect(() => {
    void fetch("/api/config/map-lbs")
      .then((r) => r.json())
      .then((j: { pickMode?: "map" | "list" }) => {
        if (j.pickMode) setPickMode(j.pickMode);
      })
      .catch(() => undefined)
      .finally(() => setCfgReady(true));
  }, []);

  function selectPlace(place: PlacePickResult) {
    sessionStorage.setItem(
      LOC_PICKER_RESULT_KEY,
      JSON.stringify({
        poiName: place.name === "当前位置" ? place.address : place.name,
        address: place.address || place.name,
        latitude: place.latitude,
        longitude: place.longitude,
        province: place.province,
        city: place.city,
        district: place.district,
      })
    );
    sessionStorage.setItem(LOC_PICKER_RETURN_KEY, returnTo);
    router.replace(returnTo);
  }

  if (!cfgReady) {
    return <p className="onboarding-sub">加载中…</p>;
  }

  const panelProps = {
    returnTo,
    onSelect: selectPlace,
    onCancel: () => router.replace(returnTo),
  };

  return pickMode === "map" ? (
    <MapPickPanel {...panelProps} />
  ) : (
    <Suspense fallback={<p className="onboarding-sub">加载中…</p>}>
      <ListPickPanel {...panelProps} />
    </Suspense>
  );
}

export default function PickLocationPage() {
  return (
    <main className="onboarding-page onboarding-page--pc">
      <div className="onboarding-card" style={{ maxWidth: 560 }}>
        <Suspense fallback={<p className="onboarding-sub">加载中…</p>}>
          <PickLocationInner />
        </Suspense>
      </div>
    </main>
  );
}
