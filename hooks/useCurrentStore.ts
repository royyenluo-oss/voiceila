"use client";

import { useCallback, useEffect, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import {
  fetchOwnedStores,
  pickValidStoreId,
  readCurrentStoreCookie,
  STORE_CHANGED_EVENT,
  syncStoreCookie,
  type OwnedStore,
} from "@/lib/store-scope";

/** 全局唯一门店上下文：与右上角 StoreSwitcher 同步，仅含授权门店 */
export function useCurrentStore() {
  const [stores, setStores] = useState<OwnedStore[]>([]);
  const [storeId, setStoreId] = useState<string | null>(() => readCurrentStoreCookie());
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    const client = createAppDbClient();
    const list = await fetchOwnedStores(client);
    setStores(list);
    const id = pickValidStoreId(list, readCurrentStoreCookie());
    if (id) {
      syncStoreCookie(id);
      setStoreId(id);
    } else {
      setStoreId(null);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const onChanged = () => {
      const id = readCurrentStoreCookie();
      setStoreId(id);
    };
    window.addEventListener(STORE_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(STORE_CHANGED_EVENT, onChanged);
  }, []);

  const storeName = stores.find((s) => s.id === storeId)?.name ?? "";

  return { stores, storeId, storeName, ready, reload };
}
