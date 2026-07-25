"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { OnboardingRegisterForm, type Industry, DEFAULT_INDUSTRY_CODE } from "@/components/onboarding/OnboardingRegisterForm";
import { buildFullAddress, type PickedLocation } from "@/lib/onboarding/picked-location";
import { applyStoreCookieFromResponse } from "@/lib/auth/onboarding-nav";
import { merchantNavigate } from "@/lib/miniprogram-bridge";
import { parseJsonResponse } from "@/lib/api/safe-json";
import { MOBILE_H5_MEDIA } from "@/lib/merchant/is-mobile-h5";
import { useOnboardingLocationPick } from "@/lib/onboarding/use-onboarding-location-pick";
import "@/components/onboarding/onboarding.css";
import "@/components/merchant/merchant-theme.css";

export default function OnboardingRegisterPage() {
  const router = useRouter();
  const [isMobileH5, setIsMobileH5] = useState(false);
  const [checking, setChecking] = useState(true);
  const [industry, setIndustry] = useState<Industry>(DEFAULT_INDUSTRY_CODE);
  const [shopName, setShopName] = useState("");
  const [contactName, setContactName] = useState("");
  const [location, setLocation] = useState<PickedLocation | null>(null);
  const [addressDetail, setAddressDetail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useOnboardingLocationPick({
    onPick: (loc, detail) => {
      setLocation(loc);
      setAddressDetail(detail);
    },
  });

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_H5_MEDIA);
    const sync = () => setIsMobileH5(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/auth/onboarding/status", { credentials: "include" });
        const j = await parseJsonResponse<{ step?: string; path?: string }>(res);
        if (!res.ok) {
          merchantNavigate("/login", router);
          return;
        }
        if (j.step !== "register" && j.step !== "invite-choice") {
          merchantNavigate(j.path ?? "/store-select", router);
        }
      } finally {
        setChecking(false);
      }
    })();
  }, [router]);

  const canSubmit =
    industry &&
    shopName.trim() &&
    contactName.trim() &&
    location?.province &&
    location?.city &&
    location?.district &&
    addressDetail.trim() &&
    !saving;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit || !location) return;
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/auth/onboarding/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          industry,
          shop_name: shopName.trim(),
          contact_name: contactName.trim(),
          poi_name: location.poiName,
          province: location.province,
          city: location.city,
          district: location.district,
          address_detail: addressDetail.trim(),
          address: buildFullAddress(location, addressDetail.trim()),
          latitude: location.latitude,
          longitude: location.longitude,
        }),
      });
      const j = await parseJsonResponse<{ ok?: boolean; error?: string; redirect?: string; storeId?: string }>(res);
      if (!res.ok || !j.ok) {
        setError(j.error ?? "保存失败");
        return;
      }
      applyStoreCookieFromResponse(j.storeId);
      merchantNavigate(j.redirect ?? "/dashboard", router);
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存异常");
    } finally {
      setSaving(false);
    }
  }

  if (checking) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center">
        <p className="text-sm text-gray-500">加载中…</p>
      </main>
    );
  }

  return (
    <main className={`onboarding-page${isMobileH5 ? " onboarding-page--h5" : " onboarding-page--pc"}`}>
      {isMobileH5 ? (
        <OnboardingRegisterForm
          variant="h5"
          industry={industry}
          onIndustryChange={setIndustry}
          shopName={shopName}
          onShopNameChange={setShopName}
          contactName={contactName}
          onContactNameChange={setContactName}
          location={location}
          onLocationChange={setLocation}
          addressDetail={addressDetail}
          onAddressDetailChange={setAddressDetail}
          saving={saving}
          error={error}
          onSubmit={handleSubmit}
          canSubmit={Boolean(canSubmit)}
        />
      ) : (
        <div className="onboarding-card">
          <div className="mb-4 flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/login/logo.png" alt="" width={40} height={40} className="rounded-xl" />
            <span className="font-semibold text-gray-800">Voiceila</span>
          </div>
          <h1 className="onboarding-title">行业选择和信息维护</h1>
          <p className="onboarding-sub">请完善店铺信息，点击定位可快速填充地址</p>
          <OnboardingRegisterForm
            variant="pc"
            industry={industry}
            onIndustryChange={setIndustry}
            shopName={shopName}
            onShopNameChange={setShopName}
            contactName={contactName}
            onContactNameChange={setContactName}
            location={location}
            onLocationChange={setLocation}
            addressDetail={addressDetail}
            onAddressDetailChange={setAddressDetail}
            saving={saving}
            error={error}
            onSubmit={handleSubmit}
            canSubmit={Boolean(canSubmit)}
          />
        </div>
      )}
    </main>
  );
}
