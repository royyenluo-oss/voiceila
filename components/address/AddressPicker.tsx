"use client";

import { useEffect, useState } from "react";
import { LocationPickerField } from "@/components/onboarding/LocationPickerField";
import "@/components/onboarding/onboarding.css";
import type { PickedLocation } from "@/lib/onboarding/picked-location";
import { buildFullAddress } from "@/lib/onboarding/picked-location";
import { parseEmbeddedChinaAddress, parseSpaceSeparatedAddress } from "@/lib/china-region";
import { useOnboardingLocationPick } from "@/lib/onboarding/use-onboarding-location-pick";

type Props = {
  /** 完整地址字符串（省 市 区 详细） */
  address: string;
  onAddressChange: (fullAddress: string) => void;
  disabled?: boolean;
  variant?: "h5" | "pc";
  label?: string;
};

function addressToLocation(addr: string): { location: PickedLocation | null; detail: string } {
  const raw = addr.trim();
  if (!raw) return { location: null, detail: "" };

  const spaced = parseSpaceSeparatedAddress(raw);
  if (spaced.matched) {
    return {
      location: {
        poiName: spaced.detail || raw,
        address: raw,
        latitude: 0,
        longitude: 0,
        province: spaced.province,
        city: spaced.city,
        district: spaced.district,
        detail: spaced.detail,
      },
      detail: spaced.detail,
    };
  }

  const embedded = parseEmbeddedChinaAddress(raw);
  if (embedded.matched) {
    return {
      location: {
        poiName: embedded.detail || raw,
        address: raw,
        latitude: 0,
        longitude: 0,
        province: embedded.province,
        city: embedded.city,
        district: embedded.district,
        detail: embedded.detail,
      },
      detail: embedded.detail,
    };
  }

  return {
    location: {
      poiName: raw,
      address: raw,
      latitude: 0,
      longitude: 0,
      detail: raw,
    },
    detail: raw,
  };
}

/**
 * 统一地址选点（与入驻注册店铺地址同一套：LocationPickerField + 地图/列表选点页）
 */
export function AddressPicker({ address, onAddressChange, disabled, variant = "pc", label }: Props) {
  const parsed = addressToLocation(address);
  const [location, setLocation] = useState<PickedLocation | null>(parsed.location);
  const [detail, setDetail] = useState(parsed.detail);

  useEffect(() => {
    const next = addressToLocation(address);
    setLocation(next.location);
    setDetail(next.detail);
  }, [address]);

  useOnboardingLocationPick({
    onPick: (loc, pickedDetail) => {
      setLocation(loc);
      setDetail(pickedDetail);
      onAddressChange(buildFullAddress(loc, pickedDetail));
    },
  });

  const field = (
    <LocationPickerField
      variant={variant}
      value={location}
      onChange={(loc) => {
        setLocation(loc);
        onAddressChange(buildFullAddress(loc, detail));
      }}
      detailAddress={detail}
      onDetailAddressChange={(v) => {
        setDetail(v);
        if (location) onAddressChange(buildFullAddress(location, v));
      }}
      disabled={disabled}
    />
  );

  if (label) {
    return (
      <div className="block text-sm">
        {label}
        <div className="mt-1">{field}</div>
      </div>
    );
  }

  return field;
}
