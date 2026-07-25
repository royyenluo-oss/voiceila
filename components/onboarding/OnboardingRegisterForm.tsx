"use client";

import { FormEvent, ReactNode } from "react";
import { LocationPickerField } from "@/components/onboarding/LocationPickerField";
import type { PickedLocation } from "@/lib/onboarding/picked-location";
import {
  DEFAULT_INDUSTRY_CODE,
  INDUSTRY_OPTIONS as PACK_OPTIONS,
  type IndustryCode,
} from "@/lib/industry/field-packs";

export type Industry = IndustryCode | "";

const INDUSTRY_OPTIONS: { value: IndustryCode; label: string; hint?: string }[] = PACK_OPTIONS.map((o) => ({
  value: o.code,
  label: o.label,
  hint: o.scenes,
}));

export { DEFAULT_INDUSTRY_CODE };

type Props = {
  variant: "h5" | "pc";
  industry: Industry;
  onIndustryChange: (v: Industry) => void;
  shopName: string;
  onShopNameChange: (v: string) => void;
  contactName: string;
  onContactNameChange: (v: string) => void;
  location: PickedLocation | null;
  onLocationChange: (v: PickedLocation) => void;
  addressDetail: string;
  onAddressDetailChange: (v: string) => void;
  saving?: boolean;
  error?: string;
  onSubmit: (e: FormEvent) => void;
  canSubmit: boolean;
  footer?: ReactNode;
  h5ReturnTab?: "create";
};

export function OnboardingRegisterForm({
  variant,
  industry,
  onIndustryChange,
  shopName,
  onShopNameChange,
  contactName,
  onContactNameChange,
  location,
  onLocationChange,
  addressDetail,
  onAddressDetailChange,
  saving,
  error,
  onSubmit,
  canSubmit,
  footer,
  h5ReturnTab,
}: Props) {
  const isH5 = variant === "h5";

  if (isH5) {
    return (
      <form className="onboarding-h5-form" onSubmit={onSubmit}>
        <div className="onboarding-h5-field onboarding-h5-field--select">
          <select
            className="onboarding-h5-select"
            value={industry}
            onChange={(e) => onIndustryChange(e.target.value as Industry)}
            disabled={saving}
          >
            <option value="" disabled>
              请选择行业
            </option>
            {INDUSTRY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <span className="onboarding-h5-chevron onboarding-h5-chevron--down" aria-hidden />
        </div>

        <div className="onboarding-h5-section-head">
          <span className="onboarding-h5-section-title">
            <em>*</em>店铺信息
          </span>
          <span className="onboarding-h5-section-hint">点击定位快速填充地址信息</span>
        </div>

        <input
          className="onboarding-h5-field"
          placeholder="请输入店铺名称"
          value={shopName}
          onChange={(e) => onShopNameChange(e.target.value)}
          disabled={saving}
        />
        <input
          className="onboarding-h5-field"
          placeholder="怎么称呼您"
          value={contactName}
          onChange={(e) => onContactNameChange(e.target.value)}
          disabled={saving}
        />
        <LocationPickerField
          variant="h5"
          value={location}
          onChange={onLocationChange}
          detailAddress={addressDetail}
          onDetailAddressChange={onAddressDetailChange}
          disabled={saving}
          h5ReturnTab={h5ReturnTab}
        />

        {error ? <p className="onboarding-error">{error}</p> : null}

        {footer ?? (
          <div className="onboarding-h5-footer">
            <button type="submit" className="onboarding-h5-submit" disabled={!canSubmit}>
              {saving ? "提交中…" : "开始使用"}
            </button>
          </div>
        )}
      </form>
    );
  }

  return (
    <form onSubmit={onSubmit}>
      <div className="onboarding-field">
        <label className="onboarding-label">
          <span>*</span> 请选择行业
        </label>
        <div className="onboarding-industry-grid">
          {INDUSTRY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`onboarding-industry-btn${industry === opt.value ? " onboarding-industry-btn--active" : ""}`}
              title={opt.hint}
              onClick={() => onIndustryChange(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="onboarding-field">
        <label className="onboarding-label">
          <span>*</span> 店铺信息
        </label>
        <input
          className="onboarding-input"
          placeholder="请输入店铺名称"
          value={shopName}
          onChange={(e) => onShopNameChange(e.target.value)}
          disabled={saving}
        />
      </div>

      <div className="onboarding-field">
        <input
          className="onboarding-input"
          placeholder="怎么称呼您"
          value={contactName}
          onChange={(e) => onContactNameChange(e.target.value)}
          disabled={saving}
        />
      </div>

      <div className="onboarding-field">
        <label className="onboarding-label">店铺地址</label>
        <LocationPickerField
          variant="pc"
          value={location}
          onChange={onLocationChange}
          detailAddress={addressDetail}
          onDetailAddressChange={onAddressDetailChange}
          disabled={saving}
        />
      </div>

      {error ? <p className="onboarding-error">{error}</p> : null}

      <button type="submit" className="onboarding-submit" disabled={!canSubmit}>
        {saving ? "提交中…" : "开始使用"}
      </button>
    </form>
  );
}
