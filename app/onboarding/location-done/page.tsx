"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  LOC_PICKER_RESULT_KEY,
  LOC_PICKER_RETURN_KEY,
  parseLocPickerRedirectSearch,
} from "@/lib/tencent/locpicker";

/** 腾讯选点组件 type=0 回跳页 */
export default function LocationDonePage() {
  const router = useRouter();

  useEffect(() => {
    const payload = parseLocPickerRedirectSearch(window.location.search);
    if (payload) {
      sessionStorage.setItem(LOC_PICKER_RESULT_KEY, JSON.stringify(payload));
    }
    const returnTo = sessionStorage.getItem(LOC_PICKER_RETURN_KEY) || "/onboarding/register";
    sessionStorage.removeItem(LOC_PICKER_RETURN_KEY);
    router.replace(returnTo);
  }, [router]);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center">
      <p className="text-sm text-gray-500">正在返回…</p>
    </main>
  );
}
