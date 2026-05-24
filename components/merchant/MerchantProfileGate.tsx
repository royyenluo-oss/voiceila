"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import {
  getPreferredDefaultRegion,
  listCityLabels,
  listDistrictLabels,
  listProvinceLabels,
  parseSpaceSeparatedAddress,
} from "@/lib/china-region";

type Status = { profileComplete: boolean; blocked?: boolean; isAdmin?: boolean; portal?: string };

export function MerchantProfileGate({ children }: { children: React.ReactNode }) {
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

  const provinceOptions = useMemo(() => listProvinceLabels(), []);
  const cityOptions = useMemo(() => listCityLabels(province), [province]);
  const districtOptions = useMemo(() => listDistrictLabels(province, city), [province, city]);

  function buildAddress() {
    return `${province} ${city} ${district} ${addressDetail}`.trim();
  }

  useEffect(() => {
    async function load() {
      const res = await fetch("/api/auth/session-context", { credentials: "include" });
      const j = (await res.json()) as Status & {
        merchant?: { shop_name?: string; contact_name?: string; contact_phone?: string; address?: string };
      };
      if (j.portal === "admin") {
        setStatus({ profileComplete: true, isAdmin: true });
        return;
      }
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
    }
    void load();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (!shopName.trim() || !contactName.trim() || !contactPhone.trim() || !buildAddress()) {
      setError("请填写全部必填项");
      return;
    }
    setSaving(true);
    const res = await fetch("/api/merchant/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shop_name: shopName.trim(),
        contact_name: contactName.trim(),
        contact_phone: contactPhone.trim(),
        address: buildAddress(),
      }),
    });
    const j = (await res.json()) as { ok?: boolean; error?: string };
    setSaving(false);
    if (!res.ok || !j.ok) {
      setError(j.error ?? "保存失败");
      return;
    }
    setStatus({ profileComplete: true });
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
          <p className="mt-1 text-sm text-gray-500">首次登录需填写店铺信息后方可使用系统。</p>
          <div className="mt-4 space-y-3">
            <label className="block text-sm">
              店铺名称 *
              <input value={shopName} onChange={(e) => setShopName(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" required />
            </label>
            <label className="block text-sm">
              负责人姓名 *
              <input value={contactName} onChange={(e) => setContactName(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" required />
            </label>
            <label className="block text-sm">
              联系手机 *
              <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" required />
            </label>
            <div className="grid grid-cols-3 gap-2">
              <select value={province} onChange={(e) => { const p = e.target.value; const c = listCityLabels(p)[0] ?? ""; setProvince(p); setCity(c); setDistrict(listDistrictLabels(p, c)[0] ?? ""); }} className="rounded-lg border px-2 py-2 text-sm">
                {provinceOptions.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
              <select value={city} onChange={(e) => { const c = e.target.value; setCity(c); setDistrict(listDistrictLabels(province, c)[0] ?? ""); }} className="rounded-lg border px-2 py-2 text-sm">
                {cityOptions.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
              <select value={district} onChange={(e) => setDistrict(e.target.value)} className="rounded-lg border px-2 py-2 text-sm">
                {districtOptions.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </div>
            <input value={addressDetail} onChange={(e) => setAddressDetail(e.target.value)} placeholder="详细地址（街道门牌号）*" className="w-full rounded-lg border px-3 py-2 text-sm" required />
          </div>
          {error ? <p className="mt-2 text-sm text-red-600">{error}</p> : null}
          <button type="submit" disabled={saving} className="mt-4 w-full rounded-lg bg-indigo-600 py-2 text-sm text-white disabled:opacity-60">
            {saving ? "保存中..." : "保存并进入系统"}
          </button>
        </form>
      </div>
    </>
  );
}
