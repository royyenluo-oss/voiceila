"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AddressPicker } from "@/components/address/AddressPicker";
import { MOBILE_H5_MEDIA } from "@/lib/merchant/is-mobile-h5";

type Merchant = {
  id: string;
  shop_name: string;
  contact_name: string;
  contact_phone: string;
  bound_phone?: string | null;
  address: string;
  status: string;
  login_count: number;
  created_at: string;
  store_count: number;
  is_chain: boolean;
  cities: string | null;
  total_stock: string;
  total_cost: string;
  total_sales: string;
};

export default function AdminMerchantsPage() {
  const router = useRouter();
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Merchant | null>(null);
  const [form, setForm] = useState({ shop_name: "", contact_name: "", contact_phone: "", address: "", status: "active" });
  const [isMobileH5, setIsMobileH5] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_H5_MEDIA);
    const sync = () => setIsMobileH5(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/merchants", { credentials: "include" });
    const j = (await res.json()) as { ok?: boolean; merchants?: Merchant[]; error?: string };
    if (res.status === 403 || res.status === 401) {
      router.replace("/staff/login");
      return;
    }
    if (!res.ok || !j.ok) {
      setError(j.error ?? "加载失败");
      setMerchants([]);
    } else {
      setMerchants(j.merchants ?? []);
      setError("");
    }
    setLoading(false);
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleStatus(m: Merchant) {
    const next = m.status === "active" ? "disabled" : "active";
    const res = await fetch(`/api/admin/merchants/${m.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: next }),
    });
    if (res.ok) void load();
  }

  function openEdit(m: Merchant) {
    setEdit(m);
    setForm({
      shop_name: m.shop_name,
      contact_name: m.contact_name,
      contact_phone: m.contact_phone,
      address: m.address,
      status: m.status,
    });
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault();
    if (!edit) return;
    const res = await fetch(`/api/admin/merchants/${edit.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setEdit(null);
      void load();
    }
  }

  return (
    <div className="space-y-4">
      <h2 className="text-2xl font-bold text-gray-800">商户管理</h2>
      <p className="text-sm text-gray-500">超级员工可查看全部商户经营概况，停用账号或修改基础信息。</p>
      {loading ? <p className="text-sm text-gray-500">加载中...</p> : null}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="overflow-x-auto rounded-xl border">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-600">
            <tr>
              <th className="px-2 py-2">店铺</th>
              <th className="px-2 py-2">连锁</th>
              <th className="px-2 py-2">城市</th>
              <th className="px-2 py-2">注册人</th>
              <th className="px-2 py-2">绑定手机</th>
              <th className="px-2 py-2">注册日</th>
              <th className="px-2 py-2">库存</th>
              <th className="px-2 py-2">总成本</th>
              <th className="px-2 py-2">销售额</th>
              <th className="px-2 py-2">登录</th>
              <th className="px-2 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            {merchants.map((m) => (
              <tr key={m.id} className="border-t">
                <td className="px-2 py-2">{m.shop_name || "—"}</td>
                <td className="px-2 py-2">{m.is_chain ? "连锁" : "单店"}</td>
                <td className="px-2 py-2">{m.cities || "—"}</td>
                <td className="px-2 py-2">{m.contact_name || "—"}</td>
                <td className="px-2 py-2">{m.bound_phone || m.contact_phone || "—"}</td>
                <td className="px-2 py-2">{new Date(m.created_at).toLocaleDateString("zh-CN")}</td>
                <td className="px-2 py-2">{m.total_stock}</td>
                <td className="px-2 py-2">{Number(m.total_cost).toFixed(2)}</td>
                <td className="px-2 py-2">{Number(m.total_sales).toFixed(2)}</td>
                <td className="px-2 py-2">{m.login_count}</td>
                <td className="px-2 py-2 whitespace-nowrap space-x-1">
                  <button type="button" onClick={() => void toggleStatus(m)} className="text-amber-700">
                    {m.status === "active" ? "停用" : "启用"}
                  </button>
                  <button type="button" onClick={() => openEdit(m)} className="text-indigo-600">
                    修改
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {edit ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={saveEdit} className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="font-semibold">修改商户信息</h3>
            <div className="mt-3 space-y-2">
              <input value={form.shop_name} onChange={(e) => setForm({ ...form, shop_name: e.target.value })} placeholder="店铺名称" className="w-full rounded border px-3 py-2 text-sm" />
              <input value={form.contact_name} onChange={(e) => setForm({ ...form, contact_name: e.target.value })} placeholder="联系人" className="w-full rounded border px-3 py-2 text-sm" />
              <input value={form.contact_phone} onChange={(e) => setForm({ ...form, contact_phone: e.target.value })} placeholder="手机" className="w-full rounded border px-3 py-2 text-sm" />
              <AddressPicker
                label="地址"
                address={form.address}
                onAddressChange={(address) => setForm({ ...form, address })}
                variant={isMobileH5 ? "h5" : "pc"}
              />
            </div>
            <div className="mt-4 flex gap-2">
              <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">
                保存
              </button>
              <button type="button" onClick={() => setEdit(null)} className="rounded-lg border px-4 py-2 text-sm">
                取消
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
