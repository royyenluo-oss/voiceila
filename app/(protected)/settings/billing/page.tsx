"use client";

import { Suspense } from "react";
import BillingPageInner from "./BillingPageInner";

export default function SettingsBillingPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-gray-400">加载中…</div>}>
      <BillingPageInner />
    </Suspense>
  );
}
