"use client";

import { MerchantPageHeader } from "@/components/merchant/MerchantPageHeader";
import { AddressPicker } from "@/components/address/AddressPicker";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie, setCurrentStoreCookie } from "@/lib/store-session";
import { getOwnerUserId } from "@/lib/owner-session";
import { MOBILE_H5_MEDIA } from "@/lib/merchant/is-mobile-h5";

type Store = {
  id: string;
  name: string;
  address: string | null;
  contact: string | null;
};

export default function StoresPage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const [stores, setStores] = useState<Store[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [contact, setContact] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [isMobileH5, setIsMobileH5] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_H5_MEDIA);
    const sync = () => setIsMobileH5(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const loadStores = useCallback(async () => {
    const ownerUserId = await getOwnerUserId(supabase);
    if (!ownerUserId) {
      setMessage("未登录，无法管理门店。");
      return;
    }

    const { data, error } = await supabase
      .from("stores")
      .select("id,name,address,contact")
      .eq("owner_user_id", ownerUserId)
      .order("created_at", { ascending: true });

    if (error) {
      setMessage(`读取门店失败：${error.message}`);
      return;
    }
    setStores(data ?? []);
  }, [supabase]);

  useEffect(() => {
    async function initStores() {
      await loadStores();
    }
    void initStores();
  }, [loadStores]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!name.trim()) {
      setMessage("门店名称不能为空");
      return;
    }

    const ownerUserId = await getOwnerUserId(supabase);
    if (!ownerUserId) {
      setMessage("未登录，无法保存门店。");
      return;
    }

    setLoading(true);
    const addr = address.trim();
    if (editingId) {
      const { error } = await supabase
        .from("stores")
        .update({
          name: name.trim(),
          address: addr,
          contact: contact.trim(),
        })
        .eq("id", editingId)
        .eq("owner_user_id", ownerUserId);
      if (error) {
        setLoading(false);
        setMessage(`更新失败：${error.message}`);
        return;
      }
      setMessage("门店更新成功");
    } else {
      const { error } = await supabase.from("stores").insert({
        owner_user_id: ownerUserId,
        name: name.trim(),
        address: addr,
        contact: contact.trim(),
      });
      if (error) {
        setLoading(false);
        setMessage(`新增失败：${error.message}`);
        return;
      }
      setMessage("门店新增成功");
    }

    setLoading(false);
    setEditingId(null);
    setName("");
    setAddress("");
    setContact("");
    await loadStores();
  }

  function handleEdit(store: Store) {
    setEditingId(store.id);
    setName(store.name);
    setAddress(store.address ?? "");
    setContact(store.contact ?? "");
  }

  async function handleDelete(storeId: string) {
    setMessage("");
    const { error } = await supabase.from("stores").delete().eq("id", storeId);
    if (error) {
      setMessage(`删除失败：${error.message}`);
      return;
    }

    if (getCurrentStoreCookie() === storeId) {
      const nextId = stores.find((item) => item.id !== storeId)?.id;
      if (nextId) setCurrentStoreCookie(nextId);
    }
    setMessage("门店删除成功");
    await loadStores();
  }

  return (
    <div className="merchant-page">
      <MerchantPageHeader
        title="门店管理"
        subtitle="可新增、编辑、删除门店；切换当前门店请使用页面右上角。"
      />

      <form onSubmit={handleSubmit} className="merchant-card grid gap-3 md:grid-cols-2">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="门店名称"
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <input
          value={contact}
          onChange={(event) => setContact(event.target.value)}
          placeholder="联系方式"
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <div className="md:col-span-2">
          <AddressPicker
            label="门店地址"
            address={address}
            onAddressChange={setAddress}
            variant={isMobileH5 ? "h5" : "pc"}
          />
        </div>
        <div className="md:col-span-2 flex gap-2">
          <button type="submit" disabled={loading} className="merchant-btn-primary">
            {editingId ? "保存编辑" : "新增门店"}
          </button>
          {editingId ? (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName("");
                setAddress("");
                setContact("");
              }}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm"
            >
              取消编辑
            </button>
          ) : null}
        </div>
      </form>

      <div className="space-y-3">
        {stores.map((store) => (
          <div key={store.id} className="rounded-xl border border-gray-200 p-4">
            <p className="font-medium text-gray-800">{store.name}</p>
            <p className="mt-1 text-sm text-gray-500">
              {store.address || "未设置地址"} · {store.contact || "未设置联系方式"}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => handleEdit(store)}
                className="rounded-lg border border-gray-300 px-3 py-1 text-sm"
              >
                编辑
              </button>
              <button
                type="button"
                onClick={() => void handleDelete(store.id)}
                className="rounded-lg border border-red-200 px-3 py-1 text-sm text-red-600"
              >
                删除
              </button>
            </div>
          </div>
        ))}
      </div>

      {message ? <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{message}</p> : null}
    </div>
  );
}
