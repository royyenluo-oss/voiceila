"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createAppDbClient } from "@/lib/app-db/client";
import { merchantNavigate } from "@/lib/miniprogram-bridge";
import { getCurrentStoreCookie, setCurrentStoreCookie } from "@/lib/store-session";
import {
  fetchOwnedStores,
  notifyStoreChanged,
  pickValidStoreId,
  STORES_UPDATED_EVENT,
  syncStoreCookie,
} from "@/lib/store-scope";

type Store = { id: string; name: string };

export function H5StoreDropdown() {
  const router = useRouter();
  const [stores, setStores] = useState<Store[]>([]);
  const [currentId, setCurrentId] = useState("");
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const supabase = createAppDbClient();
    const list = await fetchOwnedStores(supabase);
    setStores(list);
    const cookie = getCurrentStoreCookie();
    const valid = pickValidStoreId(list, cookie);
    if (valid) {
      syncStoreCookie(valid);
      setCurrentId(valid);
    } else if (list.length > 1 && !cookie) {
      merchantNavigate("/store-select", router);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onRefresh = () => void load();
    window.addEventListener(STORES_UPDATED_EVENT, onRefresh);
    window.addEventListener("pageshow", onRefresh);
    window.addEventListener("focus", onRefresh);
    return () => {
      window.removeEventListener(STORES_UPDATED_EVENT, onRefresh);
      window.removeEventListener("pageshow", onRefresh);
      window.removeEventListener("focus", onRefresh);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const scrollY = window.scrollY;
    document.body.style.top = `-${scrollY}px`;
    document.body.classList.add("h5-scroll-lock");
    return () => {
      document.body.classList.remove("h5-scroll-lock");
      document.body.style.top = "";
      window.scrollTo(0, scrollY);
    };
  }, [open]);

  const current = stores.find((s) => s.id === currentId) ?? stores[0];
  const canSwitch = stores.length > 1;

  function selectStore(id: string) {
    setCurrentStoreCookie(id);
    setCurrentId(id);
    notifyStoreChanged(id);
    setOpen(false);
    router.refresh();
  }

  if (!current) {
    return (
      <button type="button" className="sales-h5__store-name" onClick={() => merchantNavigate("/store-select", router)}>
        选择门店
      </button>
    );
  }

  return (
    <>
      <div className="sales-h5__store-wrap" ref={wrapRef}>
        <button
          type="button"
          className="sales-h5__store-name"
          onClick={() => canSwitch && setOpen((v) => !v)}
          disabled={!canSwitch}
          aria-expanded={open}
        >
          <span className="truncate">{current.name}</span>
        {canSwitch ? <span className="sales-h5__store-chevron" aria-hidden /> : null}
        </button>
      </div>
      {open && canSwitch ? (
        <div className="sales-h5__store-overlay" role="presentation" onClick={() => setOpen(false)}>
          <ul
            className="sales-h5__store-menu"
            role="listbox"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {stores.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={s.id === currentId}
                  className={`sales-h5__store-option ${s.id === currentId ? "sales-h5__store-option--active" : ""}`}
                  onClick={() => selectStore(s.id)}
                >
                  {s.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}
