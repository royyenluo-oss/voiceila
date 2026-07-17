"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { navigateByOnboarding } from "@/lib/auth/onboarding-nav";

/** 小程序绑手机/原生回调后进 H5，按入驻状态跳转 */
export default function MpContinuePage() {
  const router = useRouter();

  useEffect(() => {
    void navigateByOnboarding(router);
  }, [router]);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-slate-50">
      <p className="text-sm text-gray-500">正在进入系统…</p>
    </main>
  );
}
