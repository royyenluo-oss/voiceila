"use client";

import { MerchantAuthHeader } from "@/components/layout/MerchantAuthHeader";
import "@/components/merchant/merchant-theme.css";
import "@/components/store-select/store-select.css";

export type StoreOption = {
  id: string;
  name: string;
  address: string | null;
  contact: string | null;
};

export function StoreSelectClient({ stores }: { stores: StoreOption[] }) {
  return (
    <main className="merchant-shell store-select-page">
      <div className="store-select-page__inner">
        <MerchantAuthHeader title="选择门店" backHref="/login" backLabel="退出" />

        <section className="store-select-card">
          <h1 className="store-select-card__title">选择门店</h1>
          <p className="store-select-card__sub">请选择要进入的门店工作台</p>

          <ul className="store-select-list">
            {stores.map((store) => (
              <li key={store.id}>
                <a
                  className="store-select-item"
                  href={`/api/merchant/select-store?storeId=${encodeURIComponent(store.id)}`}
                >
                  <span className="store-select-item__main">
                    <span className="store-select-item__name">{store.name}</span>
                    <span className="store-select-item__meta">
                      {store.address || "未设置地址"}
                      {store.contact ? ` · ${store.contact}` : ""}
                    </span>
                  </span>
                  <span className="store-select-item__arrow" aria-hidden>
                    ›
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
