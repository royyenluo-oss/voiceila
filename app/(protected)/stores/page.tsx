"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie, setCurrentStoreCookie } from "@/lib/store-session";
import { getOwnerUserId } from "@/lib/owner-session";
import {
  getPreferredDefaultRegion,
  listCityLabels,
  listDistrictLabels,
  listProvinceLabels,
  parseSpaceSeparatedAddress,
} from "@/lib/china-region";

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
  const defaultRegion = useMemo(() => getPreferredDefaultRegion(), []);
  const [province, setProvince] = useState(defaultRegion.province);
  const [city, setCity] = useState(defaultRegion.city);
  const [district, setDistrict] = useState(defaultRegion.district);
  const [addressDetail, setAddressDetail] = useState("");
  const [contact, setContact] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const provinceOptions = useMemo(() => listProvinceLabels(), []);
  const cityOptions = useMemo(() => listCityLabels(province), [province]);
  const districtOptions = useMemo(() => listDistrictLabels(province, city), [province, city]);

  function buildAddress() {
    return `${province} ${city} ${district} ${addressDetail}`.trim();
  }

  function parseAddress(addr: string) {
    const r = parseSpaceSeparatedAddress(addr);
    if (r.matched) {
      setProvince(r.province);
      setCity(r.city);
      setDistrict(r.district);
      setAddressDetail(r.detail);
      return;
    }
    setAddressDetail(r.detail);
  }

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
    if (editingId) {
      const { error } = await supabase
        .from("stores")
        .update({
          name: name.trim(),
          address: buildAddress(),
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
        address: buildAddress(),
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
    setAddressDetail("");
    setContact("");
    await loadStores();
  }

  function handleEdit(store: Store) {
    setEditingId(store.id);
    setName(store.name);
    parseAddress(store.address ?? "");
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
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold text-gray-800">门店管理</h2>
        <p className="mt-1 text-sm text-gray-500">可新增、编辑、删除门店；切换当前门店请使用页面右上角。</p>
      </header>

      <form onSubmit={handleSubmit} className="grid gap-3 rounded-xl border border-gray-200 p-4 md:grid-cols-3">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="门店名称"
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <select
          value={province}
          onChange={(event) => {
            const nextProvince = event.target.value;
            const cities = listCityLabels(nextProvince);
            const nextCity = cities[0] ?? "";
            const nextDistrict = listDistrictLabels(nextProvince, nextCity)[0] ?? "";
            setProvince(nextProvince);
            setCity(nextCity);
            setDistrict(nextDistrict);
          }}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        >
          {provinceOptions.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          value={city}
          onChange={(event) => {
            const nextCity = event.target.value;
            const nextDistrict = listDistrictLabels(province, nextCity)[0] ?? "";
            setCity(nextCity);
            setDistrict(nextDistrict);
          }}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        >
          {cityOptions.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select
          value={district}
          onChange={(event) => setDistrict(event.target.value)}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        >
          {districtOptions.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <input
          value={addressDetail}
          onChange={(event) => setAddressDetail(event.target.value)}
          placeholder="详细地址（街道门牌号）"
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm md:col-span-2"
        />
        <input
          value={contact}
          onChange={(event) => setContact(event.target.value)}
          placeholder="联系方式"
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <div className="md:col-span-3 flex gap-2">
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {editingId ? "保存编辑" : "新增门店"}
          </button>
          {editingId ? (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setName("");
                setAddressDetail("");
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
