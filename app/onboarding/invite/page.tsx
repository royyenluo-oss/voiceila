"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { OnboardingRegisterForm, type Industry, DEFAULT_INDUSTRY_CODE } from "@/components/onboarding/OnboardingRegisterForm";
import type { PickedLocation } from "@/lib/onboarding/picked-location";
import { buildFullAddress } from "@/lib/onboarding/picked-location";
import { applyStoreCookieFromResponse } from "@/lib/auth/onboarding-nav";
import { parseJsonResponse } from "@/lib/api/safe-json";
import { MOBILE_H5_MEDIA } from "@/lib/merchant/is-mobile-h5";
import type { PendingStaffInvite } from "@/lib/auth/onboarding";
import { useOnboardingLocationPick } from "@/lib/onboarding/use-onboarding-location-pick";
import "@/components/onboarding/onboarding.css";
import "@/components/merchant/merchant-theme.css";

type Tab = "invite" | "create";

export default function OnboardingInvitePage() {
  const router = useRouter();
  const [isMobileH5, setIsMobileH5] = useState(false);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [invites, setInvites] = useState<PendingStaffInvite[]>([]);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Tab>("invite");

  const [industry, setIndustry] = useState<Industry>(DEFAULT_INDUSTRY_CODE);
  const [shopName, setShopName] = useState("");
  const [contactName, setContactName] = useState("");
  const [location, setLocation] = useState<PickedLocation | null>(null);
  const [addressDetail, setAddressDetail] = useState("");
  const [saving, setSaving] = useState(false);
  const [createError, setCreateError] = useState("");

  useOnboardingLocationPick({
    onPick: (loc, detail) => {
      setLocation(loc);
      setAddressDetail(detail);
      setTab("create");
    },
    restoreCreateTab: () => setTab("create"),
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
        const j = await parseJsonResponse<{
          step?: string;
          path?: string;
          pendingInvites?: PendingStaffInvite[];
        }>(res);
        if (!res.ok) {
          router.replace("/login");
          return;
        }
        if (j.step !== "invite-choice") {
          router.replace(j.path ?? "/store-select");
          return;
        }
        setInvites(j.pendingInvites ?? []);
      } finally {
        setLoading(false);
      }
    })();
  }, [router]);

  async function handleJoin(invite: PendingStaffInvite) {
    setError("");
    setJoining(true);
    try {
      const storeId = invite.storePreview.length === 1 ? invite.storePreview[0].id : undefined;
      const res = await fetch("/api/auth/onboarding/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ inviteId: invite.id, storeId }),
      });
      const j = await parseJsonResponse<{ ok?: boolean; error?: string; redirect?: string; storeId?: string | null }>(
        res
      );
      if (!res.ok || !j.ok) {
        setError(j.error ?? "加入失败");
        return;
      }
      applyStoreCookieFromResponse(j.storeId);
      router.replace(j.redirect ?? "/dashboard");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "加入异常");
    } finally {
      setJoining(false);
    }
  }

  const canCreate =
    industry &&
    shopName.trim() &&
    contactName.trim() &&
    location?.province &&
    location?.city &&
    location?.district &&
    addressDetail.trim() &&
    !saving;

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!canCreate || !location) return;
    setCreateError("");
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
        setCreateError(j.error ?? "保存失败");
        return;
      }
      applyStoreCookieFromResponse(j.storeId);
      router.replace(j.redirect ?? "/dashboard");
      router.refresh();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "保存异常");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center">
        <p className="text-sm text-gray-500">加载中…</p>
      </main>
    );
  }

  if (isMobileH5) {
    return (
      <main className="onboarding-page onboarding-page--h5">
        <div className="onboarding-h5-tabs">
          <button
            type="button"
            className={`onboarding-h5-tab${tab === "invite" ? " onboarding-h5-tab--active" : ""}`}
            onClick={() => setTab("invite")}
          >
            邀请我加入
          </button>
          <button
            type="button"
            className={`onboarding-h5-tab${tab === "create" ? " onboarding-h5-tab--active" : ""}`}
            onClick={() => setTab("create")}
          >
            创建我的店铺
          </button>
        </div>

        {tab === "invite" ? (
          <div className="onboarding-h5-invite-panel">
            {invites.map((inv) => (
              <button
                key={inv.id}
                type="button"
                className="onboarding-h5-invite-card"
                disabled={joining}
                onClick={() => void handleJoin(inv)}
              >
                <p className="onboarding-h5-invite-card__label">店铺信息</p>
                <p className="onboarding-h5-invite-card__shop">{inv.shopName}</p>
                <div className="onboarding-h5-invite-card__row">
                  <span>邀请人</span>
                  <span>{inv.inviterName}</span>
                </div>
              </button>
            ))}
            {error ? <p className="onboarding-error">{error}</p> : null}
          </div>
        ) : (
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
            error={createError}
            onSubmit={handleCreate}
            canSubmit={Boolean(canCreate)}
            h5ReturnTab="create"
          />
        )}
      </main>
    );
  }

  return (
    <main className="onboarding-page onboarding-page--pc">
      <div className="onboarding-card">
        <div className="mb-4 flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/login/logo.png" alt="" width={40} height={40} className="rounded-xl" />
          <span className="font-semibold text-gray-800">Voiceila</span>
        </div>

        <h1 className="onboarding-title">邀请你加入店铺</h1>
        <p className="onboarding-sub">选择加入已有店铺，或新建自己的店铺</p>

        <div className="onboarding-invite-list">
          {invites.map((inv) => (
            <button
              key={inv.id}
              type="button"
              className="onboarding-invite-item"
              disabled={joining}
              onClick={() => void handleJoin(inv)}
            >
              <p className="onboarding-invite-item__name">{inv.shopName}</p>
              <p className="onboarding-invite-item__meta">
                邀请人：{inv.inviterName} · 角色：{inv.roleName}
              </p>
            </button>
          ))}
        </div>

        <button
          type="button"
          className="onboarding-link-btn"
          disabled={joining}
          onClick={() => router.replace("/onboarding/register")}
        >
          我要新建自己的店铺
        </button>

        {error ? <p className="onboarding-error">{error}</p> : null}
      </div>
    </main>
  );
}
