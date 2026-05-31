"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie, setCurrentStoreCookie } from "@/lib/store-session";
import { fetchOwnedStores, notifyStoreChanged, pickValidStoreId, syncStoreCookie } from "@/lib/store-scope";
import { getOwnerUserId } from "@/lib/owner-session";

type Store = { id: string; name: string };

export function StoreSwitcher() {
  const router = useRouter();
  const [stores, setStores] = useState<Store[]>([]);
  const [currentId, setCurrentId] = useState("");

  const load = useCallback(async () => {
    const supabase = createAppDbClient();
    const oid = await getOwnerUserId(supabase);
    if (!oid) return;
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

  if (stores.length <= 1) {
    const name = stores[0]?.name ?? "门店";
    return <span className="hidden text-xs text-gray-600 md:inline">{name}</span>;
  }

  return (
    <select
      value={currentId}
      onChange={(e) => onChange(e.target.value)}
      className="max-w-[140px] rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1.5 text-xs text-indigo-800 md:max-w-[180px] md:text-sm"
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
