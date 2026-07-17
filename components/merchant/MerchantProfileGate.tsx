"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AddressPicker } from "@/components/address/AddressPicker";
import type { MerchantProfileField } from "@/lib/merchant/ensure";
import { MOBILE_H5_MEDIA } from "@/lib/merchant/is-mobile-h5";
import { useSessionContext } from "@/components/auth/SessionContext";

type Status = {
  profileComplete: boolean;
  blocked?: boolean;
  isAdmin?: boolean;
  portal?: string;
  profileMissing?: MerchantProfileField[];
};

export function MerchantProfileGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const session = useSessionContext();
  const [status, setStatus] = useState<Status | null>(null);
  const [shopName, setShopName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [address, setAddress] = useState("");
  const [isMobileH5, setIsMobileH5] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isOwner = session.roleKey === "owner" || session.roleKey === null;

  const missing = status?.profileMissing ?? [];
  const needShop = missing.includes("shop_name");
  const needContact = missing.includes("contact_name");
  const needPhone = missing.includes("contact_phone");
  const needAddress = missing.includes("address");

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_H5_MEDIA);
    const sync = () => setIsMobileH5(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (session.loading) return;
    if (session.portal === "admin") {
      setStatus({ profileComplete: true, isAdmin: true });
      return;
    }
    if (session.portal !== "merchant") return;

    if (!session.profileComplete && isOwner) {
      router.replace("/onboarding/register");
      return;
    }

    const j = {
      profileComplete: session.profileComplete,
      profileMissing: session.profileMissing,
      blocked: session.blocked,
      merchant: session.merchant,
    };
    setStatus(j);
    if (j.merchant?.shop_name) setShopName(j.merchant.shop_name);
    if (j.merchant?.contact_name) setContactName(j.merchant.contact_name);
    if (j.merchant?.contact_phone) setContactPhone(j.merchant.contact_phone);
    if (j.merchant?.address) setAddress(j.merchant.address);
  }, [session, isOwner, router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");

    const payload: Record<string, string> = {};
    if (needShop) {
      if (!shopName.trim()) {
        setError("请填写店铺名称");
        return;
      }
      payload.shop_name = shopName.trim();
    }
    if (needContact) {
      if (!contactName.trim()) {
        setError("请填写负责人姓名");
        return;
      }
      payload.contact_name = contactName.trim();
    }
    if (needPhone) {
      if (!contactPhone.trim()) {
        setError("请填写联系手机");
        return;
      }
      payload.contact_phone = contactPhone.trim();
    }
    if (needAddress) {
      if (!address.trim()) {
        setError("请填写完整地址");
        return;
      }
      payload.address = address.trim();
    }

    setSaving(true);
    const res = await fetch("/api/merchant/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const j = (await res.json()) as { ok?: boolean; error?: string; profileComplete?: boolean };
    setSaving(false);
    if (!res.ok || !j.ok) {
      setError(j.error ?? "保存失败");
      return;
    }
    setStatus({ profileComplete: true, profileMissing: [] });
    void session.refresh();
  }

  if (session.loading || (!session.profileComplete && isOwner)) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-[#fff8f5]">
        <p className="text-sm text-gray-500">正在跳转…</p>
      </main>
    );
  }

  if (!status) return <>{children}</>;
  if (status.isAdmin || status.profileComplete) return <>{children}</>;

  if (status.blocked) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="max-w-md rounded-2xl bg-white p-6 text-center shadow-xl">
          <h3 className="text-lg font-semibold text-gray-800">账号已停用</h3>
          <p className="mt-2 text-sm text-gray-600">您的商户账号已被管理员停用，无法继续使用系统。</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {children}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <form onSubmit={handleSubmit} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
          <h3 className="text-lg font-semibold text-gray-800">完善商户信息</h3>
          <p className="mt-1 text-sm text-gray-500">请补全以下未填写的信息，已保存的内容无需重复填写。</p>
          <div className="mt-4 space-y-3">
            {needShop ? (
              <label className="block text-sm">
                店铺名称 *
                <input
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="mt-1 w-full rounded-lg border px-3 py-2"
                  required
                />
              </label>
            ) : null}
            {needContact ? (
              <label className="block text-sm">
                负责人姓名 *
                <input
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="mt-1 w-full rounded-lg border px-3 py-2"
                  required
                />
              </label>
            ) : null}
            {needPhone ? (
              <label className="block text-sm">
                联系手机 *
                <input
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border px-3 py-2"
                  required
                />
              </label>
            ) : null}
            {needAddress ? (
              <AddressPicker
                label="店铺地址 *"
                address={address}
                onAddressChange={setAddress}
                variant={isMobileH5 ? "h5" : "pc"}
              />
            ) : null}
          </div>
          {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
          <button
            type="submit"
            disabled={saving}
            className="mt-4 w-full rounded-lg bg-[#ff6b00] py-2 text-sm text-white disabled:opacity-60"
          >
            {saving ? "保存中..." : "保存并进入系统"}
          </button>
        </form>
      </div>
    </>
  );
}
