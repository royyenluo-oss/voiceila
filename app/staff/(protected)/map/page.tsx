"use client";

import { FormEvent, useEffect, useState } from "react";

import type { MapProvider } from "@/lib/map/provider";

type MapConfig = {
  provider: MapProvider;
  providerLabel: string;
  pickMode: "map" | "list";
  pickModeLabel: string;
  tencentConfigured: boolean;
  amapConfigured: boolean;
  amapJsConfigured: boolean;
  baiduConfigured: boolean;
  baiduJsConfigured: boolean;
  envHints: string[];
};

export default function AdminMapConfigPage() {
  const [config, setConfig] = useState<MapConfig | null>(null);
  const [provider, setProvider] = useState<MapProvider>("tencent");
  const [pickMode, setPickMode] = useState<"map" | "list">("map");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/admin/system-config/map", { credentials: "include" });
        const j = (await res.json()) as { ok?: boolean; config?: MapConfig; error?: string };
        if (!res.ok || !j.config) {
          setError(j.error ?? "加载失败");
          return;
        }
        setConfig(j.config);
        setProvider(j.config.provider);
        setPickMode(j.config.pickMode);
      } catch (e) {
        setError(e instanceof Error ? e.message : "加载失败");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/admin/system-config/map", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ map_provider: provider, map_pick_mode: pickMode }),
      });
      const j = (await res.json()) as { ok?: boolean; config?: MapConfig; error?: string; message?: string };
      if (!res.ok || !j.ok) {
        setError(j.error ?? "保存失败");
        return;
      }
      if (j.config) setConfig(j.config);
      setMessage(j.message ?? "已保存");
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-slate-500">加载中…</p>;

  return (
    <div className="max-w-2xl">
      <h2 className="text-lg font-semibold text-slate-900">地图设置</h2>
      <p className="mt-1 text-sm text-slate-500">
        选择地图品牌与选点交互方式。Key 请在 <code className="text-xs">.env.local</code> 配置。
      </p>

      <form className="mt-6 space-y-5" onSubmit={(e) => void handleSubmit(e)}>
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-slate-700">地图品牌</legend>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4 has-[:checked]:border-slate-900 has-[:checked]:bg-slate-50">
            <input
              type="radio"
              name="provider"
              value="tencent"
              checked={provider === "tencent"}
              onChange={() => setProvider("tencent")}
              className="mt-1"
            />
            <span>
              <span className="font-medium text-slate-900">腾讯地图</span>
              <span className={`mt-1 block text-xs ${config?.tencentConfigured ? "text-green-600" : "text-amber-600"}`}>
                {config?.tencentConfigured ? "已检测到腾讯 Key" : "未检测到 VITE_TENCENT_LBS_KEY"}
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4 has-[:checked]:border-slate-900 has-[:checked]:bg-slate-50">
            <input
              type="radio"
              name="provider"
              value="amap"
              checked={provider === "amap"}
              onChange={() => setProvider("amap")}
              className="mt-1"
            />
            <span>
              <span className="font-medium text-slate-900">高德地图</span>
              <span className={`mt-1 block text-xs ${config?.amapConfigured ? "text-green-600" : "text-amber-600"}`}>
                {config?.amapConfigured ? "已检测到 Web 服务 Key" : "未检测到 AMAP_WEBSERVICE_KEY"}
              </span>
              {provider === "amap" && pickMode === "map" ? (
                <span className={`mt-1 block text-xs ${config?.amapJsConfigured ? "text-green-600" : "text-amber-600"}`}>
                  {config?.amapJsConfigured ? "已检测到 Web JS Key + Secret" : "地图选点还需 AMAP_WEB_KEY + AMAP_WEB_SECRET"}
                </span>
              ) : null}
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4 has-[:checked]:border-slate-900 has-[:checked]:bg-slate-50">
            <input
              type="radio"
              name="provider"
              value="baidu"
              checked={provider === "baidu"}
              onChange={() => setProvider("baidu")}
              className="mt-1"
            />
            <span>
              <span className="font-medium text-slate-900">百度地图</span>
              <span className={`mt-1 block text-xs ${config?.baiduConfigured ? "text-green-600" : "text-amber-600"}`}>
                {config?.baiduConfigured ? "已检测到 Web 服务 AK" : "未检测到 BAIDU_MAP_SERVER_AK"}
              </span>
              {provider === "baidu" && pickMode === "map" ? (
                <span className={`mt-1 block text-xs ${config?.baiduJsConfigured ? "text-green-600" : "text-amber-600"}`}>
                  {config?.baiduJsConfigured ? "已检测到浏览器端 AK" : "地图选点还需 BAIDU_MAP_JS_AK"}
                </span>
              ) : null}
            </span>
          </label>
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="text-sm font-medium text-slate-700">选点方式</legend>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4 has-[:checked]:border-slate-900 has-[:checked]:bg-slate-50">
            <input
              type="radio"
              name="pickMode"
              value="map"
              checked={pickMode === "map"}
              onChange={() => setPickMode("map")}
              className="mt-1"
            />
            <span>
              <span className="font-medium text-slate-900">地图选点（默认）</span>
              <span className="mt-1 block text-xs text-slate-500">
                地图拖动选位置 + 下方地址列表 + 搜索。腾讯嵌入选点组件；高德/百度使用 Web JS 地图。
              </span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-4 has-[:checked]:border-slate-900 has-[:checked]:bg-slate-50">
            <input
              type="radio"
              name="pickMode"
              value="list"
              checked={pickMode === "list"}
              onChange={() => setPickMode("list")}
              className="mt-1"
            />
            <span>
              <span className="font-medium text-slate-900">列表选点</span>
              <span className="mt-1 block text-xs text-slate-500">仅搜索 + 附近列表，不展示地图（适合低配或调试）。</span>
            </span>
          </label>
        </fieldset>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-green-600">{message}</p> : null}

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {saving ? "保存中…" : "保存设置"}
        </button>
      </form>
    </div>
  );
}
