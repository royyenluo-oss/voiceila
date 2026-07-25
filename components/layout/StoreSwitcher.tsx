"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie, setCurrentStoreCookie } from "@/lib/store-session";
import { fetchOwnedStores, notifyStoreChanged, pickValidStoreId, syncStoreCookie } from "@/lib/store-scope";

type Store = { id: string; name: string };

export function StoreSwitcher() {
  const router = useRouter();
  const [stores, setStores] = useState<Store[]>([]);
  const [currentId, setCurrentId] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const supabase = createAppDbClient();
    const list = await fetchOwnedStores(supabase);
    setStores(list);
    const cookie = getCurrentStoreCookie();
    const valid = pickValidStoreId(list, cookie);
    if (valid) {
      syncStoreCookie(valid);
      setCurrentId(valid);
    } else if (list.length > 1 && !cookie) {
      router.push("/store-select");
    }
    setLoading(false);
  }, [router]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  function onChange(storeId: string) {
    setCurrentStoreCookie(storeId);
    setCurrentId(storeId);
    notifyStoreChanged(storeId);
    router.refresh();
  }

  if (loading) {
    return <span className="text-xs text-gray-400">门店…</span>;
  }

  if (stores.length === 0) {
    return (
      <button
        type="button"
        onClick={() => router.push("/store-select")}
        className="merchant-btn-secondary px-2 py-1.5 text-xs"
      >
        选择门店
      </button>
    );
  }

  if (stores.length === 1) {
    return (
      <span className="max-w-[120px] truncate rounded-lg border border-indigo-200 bg-[#eef2ff] px-2 py-1.5 text-xs font-medium text-[#c2410c] md:max-w-[200px] md:text-sm">
        {stores[0].name}
      </span>
    );
  }

  return (
    <select
      value={currentId}
      onChange={(e) => onChange(e.target.value)}
      className="max-w-[120px] rounded-lg border border-indigo-200 bg-[#eef2ff] px-2 py-1.5 text-xs font-medium text-[#c2410c] md:max-w-[180px] md:text-sm"
      aria-label="切换门店"
    >
      <option value="" disabled>
        选择门店
      </option>
      {stores.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  );
}
