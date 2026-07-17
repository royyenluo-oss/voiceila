"use client";

import { useEffect, useState } from "react";
import type { PickedLocation } from "@/lib/onboarding/picked-location";
import { formatRegionLabel } from "@/lib/onboarding/location-fill";
import { LOC_PICKER_RETURN_KEY } from "@/lib/tencent/locpicker";
import {
  ONBOARDING_H5_TAB_CREATE,
  persistOnboardingH5Tab,
} from "@/lib/onboarding/pick-session";
import type { MapProvider } from "@/lib/map/provider";
import { isJssdkDebugEnabled } from "@/lib/wechat/jssdk-client";
import {
  canUseMiniProgramChooseLocation,
  openMiniProgramChooseLocation,
} from "@/lib/miniprogram/choose-location";

export type { PickedLocation } from "@/lib/onboarding/picked-location";

type Props = {
  value: PickedLocation | null;
  onChange: (loc: PickedLocation) => void;
  detailAddress: string;
  onDetailAddressChange: (v: string) => void;
  disabled?: boolean;
  variant?: "h5" | "pc";
  /** H5 双 Tab 页：选点返回后恢复到「创建我的店铺」 */
  h5ReturnTab?: typeof ONBOARDING_H5_TAB_CREATE;
};

export function LocationPickerField({
  value,
  onChange,
  detailAddress,
  onDetailAddressChange,
  disabled,
  variant = "pc",
  h5ReturnTab,
}: Props) {
  const [error, setError] = useState("");
  const [quotaWarn, setQuotaWarn] = useState("");
  const [debugInfo, setDebugInfo] = useState("");
  const [loading, setLoading] = useState(false);
  const [mapProvider, setMapProvider] = useState<MapProvider>("tencent");

  const mapDebug =
    typeof window !== "undefined" &&
    (isJssdkDebugEnabled() ||
      new URLSearchParams(window.location.search).get("map_debug") === "1");

  useEffect(() => {
    void fetch("/api/config/map-lbs")
      .then((r) => r.json())
      .then(
        (j: {
          provider?: MapProvider;
        }) => {
          if (j.provider) setMapProvider(j.provider);
        }
      )
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (mapProvider !== "tencent") return;
    void fetch("/api/tencent/diagnostic")
      .then((r) => r.json())
      .then((j: { ok?: boolean; tencent?: { probes?: { status?: number }[] } }) => {
        if (j.ok && j.tencent?.probes?.some((p) => p.status === 121)) {
          setQuotaWarn("地图 Key 今日配额已满，地点列表可能无法加载；可在地图上拖动标记后点确定。");
        }
      })
      .catch(() => undefined);
  }, [mapProvider]);

  useEffect(() => {
    if (!mapDebug || mapProvider !== "tencent") return;
    void fetch("/api/tencent/diagnostic")
      .then((r) => r.json())
      .then((j) => {
        if (j.ok) setDebugInfo(JSON.stringify(j, null, 2));
      })
      .catch(() => undefined);
  }, [mapDebug, mapProvider]);

  function openLocationPicker() {
    const returnPath = window.location.pathname + window.location.search;
    sessionStorage.setItem(LOC_PICKER_RETURN_KEY, returnPath);
    if (h5ReturnTab) persistOnboardingH5Tab(h5ReturnTab);

    const pickUrl = `/onboarding/pick-location?return=${encodeURIComponent(returnPath)}`;
    window.location.assign(pickUrl);
  }

  async function handlePick() {
    if (disabled || loading) return;
    setError("");
    setLoading(true);
    try {
      if (canUseMiniProgramChooseLocation()) {
        openMiniProgramChooseLocation({
          returnPath: window.location.pathname + window.location.search,
          h5ReturnTab,
        });
        return;
      }
      openLocationPicker();
    } catch (e) {
      setError(e instanceof Error ? e.message : "选点失败");
    } finally {
      setLoading(false);
    }
  }

  const regionLabel = formatRegionLabel(value);
  const isH5 = variant === "h5";

  return (
    <>
      {isH5 ? (
        <>
          <button
            type="button"
            className="onboarding-h5-field onboarding-h5-field--link"
            onClick={() => void handlePick()}
            disabled={disabled || loading}
          >
            <span className={regionLabel ? "onboarding-h5-field__value" : "onboarding-h5-field__placeholder"}>
              {loading ? "定位中…" : regionLabel || "省、市、区"}
            </span>
            <span className="onboarding-h5-chevron" aria-hidden />
          </button>
          <input
            className="onboarding-h5-field"
            placeholder="详细地址"
            value={detailAddress}
            onChange={(e) => onDetailAddressChange(e.target.value)}
            disabled={disabled}
          />
        </>
      ) : (
        <>
          <div className="onboarding-address-row">
            <input
              className="onboarding-input"
              readOnly
              placeholder="省、市、区"
              value={regionLabel}
              onClick={() => void handlePick()}
            />
            <button
              type="button"
              className="onboarding-locate-btn"
              onClick={() => void handlePick()}
              disabled={disabled || loading}
            >
              {loading ? "…" : "定位"}
            </button>
          </div>
          <div className="onboarding-field" style={{ marginTop: "0.75rem" }}>
            <input
              className="onboarding-input"
              placeholder="详细地址"
              value={detailAddress}
              onChange={(e) => onDetailAddressChange(e.target.value)}
              disabled={disabled}
            />
          </div>
        </>
      )}
      {error ? <p className="onboarding-error">{error}</p> : null}
      {!error && quotaWarn ? (
        <p className="onboarding-sub" style={{ marginTop: 6, color: "#b45309" }}>
          {quotaWarn}
        </p>
      ) : null}
      {mapDebug && debugInfo ? (
        <pre
          className="onboarding-sub"
          style={{ marginTop: 8, fontSize: 11, whiteSpace: "pre-wrap", wordBreak: "break-all" }}
        >
          {debugInfo}
        </pre>
      ) : null}
    </>
  );
}
