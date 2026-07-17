import type { AppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie, setCurrentStoreCookie } from "@/lib/store-session";

export type OwnedStore = { id: string; name: string };

export const STORE_CHANGED_EVENT = "inventory-store-changed";
export const STORES_UPDATED_EVENT = "voiceila:stores-updated";

export function notifyStoresUpdated() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STORES_UPDATED_EVENT));
  }
}

export function notifyStoreChanged(storeId: string) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STORE_CHANGED_EVENT, { detail: { storeId } }));
  }
}

/** 返回当前账号可访问门店（由 /api/db/execute 租户隔离自动过滤） */
export async function fetchOwnedStores(client: AppDbClient): Promise<OwnedStore[]> {
  const { data: userRes } = await client.auth.getUser();
  if (!userRes.user?.id) return [];

  const { data, error } = await client.from("stores").select("id,name").order("created_at", { ascending: true });
  if (error) return [];
  return (data as OwnedStore[]) ?? [];
}

/** 校验 Cookie 中的门店是否在授权列表内 */
export function pickValidStoreId(stores: OwnedStore[], cookie: string | null): string | null {
  if (cookie && stores.some((s) => s.id === cookie)) return cookie;
  if (stores.length === 1) return stores[0].id;
  return stores[0]?.id ?? null;
}

export function syncStoreCookie(storeId: string | null) {
  if (storeId) setCurrentStoreCookie(storeId);
}

export function readCurrentStoreCookie(): string | null {
  return getCurrentStoreCookie();
}
