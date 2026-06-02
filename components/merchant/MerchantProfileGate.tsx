"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  getPreferredDefaultRegion,
  listCityLabels,
  listDistrictLabels,
  listProvinceLabels,
  parseSpaceSeparatedAddress,
} from "@/lib/china-region";
import type { MerchantProfileField } from "@/lib/merchant/ensure";
import { useSessionContext } from "@/components/auth/SessionContext";

type Status = {
  profileComplete: boolean;
  blocked?: boolean;
  isAdmin?: boolean;
  portal?: string;
  profileMissing?: MerchantProfileField[];
};

export function MerchantProfileGate({ children }: { children: React.ReactNode }) {
  const session = useSessionContext();
  const [status, setStatus] = useState<Status | null>(null);
  const [shopName, setShopName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const defaultRegion = useMemo(() => getPreferredDefaultRegion(), []);
  const [province, setProvince] = useState(defaultRegion.province);
  const [city, setCity] = useState(defaultRegion.city);
  const [district, setDistrict] = useState(defaultRegion.district);
  const [addressDetail, setAddressDetail] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const missing = status?.profileMissing ?? [];
  const needShop = missing.includes("shop_name");
  const needContact = missing.includes("contact_name");
  const needPhone = missing.includes("contact_phone");
  const needAddress = missing.includes("address");

  const provinceOptions = useMemo(() => listProvinceLabels(), []);
  const cityOptions = useMemo(() => listCityLabels(province), [province]);
  const districtOptions = useMemo(() => listDistrictLabels(province, city), [province, city]);

  function buildAddress() {
    return `${province} ${city} ${district} ${addressDetail}`.trim();
  }

  useEffect(() => {
    if (session.loading) return;
    if (session.portal === "admin") {
      setStatus({ profileComplete: true, isAdmin: true });
      return;
    }
    if (session.portal !== "merchant") return;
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
    if (j.merchant?.address) {
      const r = parseSpaceSeparatedAddress(j.merchant.address);
      if (r.matched) {
        setProvince(r.province);
        setCity(r.city);
        setDistrict(r.district);
        setAddressDetail(r.detail);
      } else {
        setAddressDetail(j.merchant.address);
      }
    }
  }, [session]);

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
      const addr = buildAddress();
      if (!addr || !addressDetail.trim()) {
        setError("请填写完整地址");
        return;
      }
      payload.address = addr;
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
              <>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={province}
                    onChange={(e) => {
                      const p = e.target.value;
                      const c = listCityLabels(p)[0] ?? "";
                      setProvince(p);
                      setCity(c);
                      setDistrict(listDistrictLabels(p, c)[0] ?? "");
                    }}
                    className="rounded-lg border px-2 py-2 text-sm"
                  >
                    {provinceOptions.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                  <select
                    value={city}
                    onChange={(e) => {
                      const c = e.target.value;
                      setCity(c);
                      setDistrict(listDistrictLabels(province, c)[0] ?? "");
                    }}
                    className="rounded-lg border px-2 py-2 text-sm"
                  >
                    {cityOptions.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="rounded-lg border px-2 py-2 text-sm"
                  >
                    {districtOptions.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  value={addressDetail}
                  onChange={(e) => setAddressDetail(e.target.value)}
                  placeholder="详细地址（街道门牌号）*"
                  className="w-full rounded-lg border px-3 py-2 text-sm"
                  required
                />
              </>
            ) : null}
          </div>
          {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
          <button
            type="submit"
            disabled={saving}
            className="mt-4 w-full rounded-lg bg-indigo-600 py-2 text-sm text-white disabled:opacity-60"
          >
            {saving ? "保存中..." : "保存并进入系统"}
          </button>
        </form>
      </div>
    </>
  );
}
