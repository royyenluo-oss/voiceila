"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createAppDbClient } from "@/lib/app-db/client";
import { setCurrentStoreCookie } from "@/lib/store-session";
import { getOwnerUserId } from "@/lib/owner-session";
import { MerchantAuthHeader } from "@/components/layout/MerchantAuthHeader";
import "@/components/merchant/merchant-theme.css";

type Store = {
  id: string;
  name: string;
  address: string | null;
  contact: string | null;
};

export default function StoreSelectPage() {
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function init() {
      try {
        const bindRes = await fetch("/api/auth/bind-phone/status", { credentials: "include" });
        const bindJ = (await bindRes.json()) as { requireBind?: boolean };
        if (bindRes.ok && bindJ.requireBind) {
          router.replace("/bind-phone");
          return;
        }
      } catch {
        /* ignore */
      }

      const ownerUserId = await getOwnerUserId(supabase);
      if (!ownerUserId) {
        setMessage("未登录，请先登录后再选择门店。");
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from("stores")
        .select("id,name,address,contact")
        .eq("owner_user_id", ownerUserId)
        .order("created_at", { ascending: true });

      if (error) {
        setMessage(`读取门店失败：${error.message}`);
        setLoading(false);
        return;
      }

      let list = data ?? [];

      if (list.length === 0) {
        const { data: created, error: createError } = await supabase
          .from("stores")
          .insert({
            owner_user_id: ownerUserId,
            name: "默认门店",
            address: "",
            contact: "",
          })
          .select("id,name,address,contact")
          .single();

        if (createError || !created) {
          setMessage(`创建默认门店失败：${createError?.message ?? "未知错误"}`);
          setLoading(false);
          return;
        }
        list = [created];
      }

      setStores(list);
      setLoading(false);

      if (list.length === 1) {
        setCurrentStoreCookie(list[0].id);
        router.replace("/dashboard");
      }
    }

    init();
  }, [router, supabase]);

  function handleSelectStore(storeId: string) {
    setCurrentStoreCookie(storeId);
    router.replace("/dashboard");
  }

  return (
    <main className="merchant-shell min-h-screen bg-gradient-to-br from-pink-50 to-indigo-50 px-4 py-6">
      <div className="mx-auto max-w-xl">
        <MerchantAuthHeader title="选择门店" backHref="/login" backLabel="退出" />
      <section className="rounded-2xl bg-white p-6 shadow-lg">
        <h1 className="text-2xl font-bold text-gray-800">选择门店</h1>
        <p className="mt-1 text-sm text-gray-500">登录后请选择要进入的门店工作台。</p>

        {loading ? <p className="mt-6 text-sm text-gray-500">加载门店中...</p> : null}
        {message ? <p className="mt-6 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{message}</p> : null}

        {!loading && !message ? (
          <div className="mt-6 space-y-3">
            {stores.map((store) => (
              <button
                key={store.id}
                type="button"
                onClick={() => handleSelectStore(store.id)}
                className="w-full rounded-xl border border-gray-200 p-4 text-left transition hover:border-indigo-300 hover:bg-indigo-50"
              >
                <p className="font-medium text-gray-800">{store.name}</p>
                <p className="mt-1 text-sm text-gray-500">
                  {store.address || "未设置地址"} · {store.contact || "未设置联系方式"}
                </p>
              </button>
            ))}
          </div>
        ) : null}
      </section>
      </div>
    </main>
  );
}
