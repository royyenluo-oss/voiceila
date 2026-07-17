"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { navigateByOnboarding } from "@/lib/auth/onboarding-nav";
import { isMiniProgramWebView, mpHardNavigate, redirectMiniProgram } from "@/lib/miniprogram-bridge";

/** @deprecated 仅兼容旧版小程序包；新版请直接进 /store-select */
export default function MpCheckPage() {
  const router = useRouter();
  const [hint, setHint] = useState("正在进入…");

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const r = await fetch("/api/auth/session", { credentials: "include", cache: "no-store" });
        const j = (await r.json()) as { user?: { id: string } | null };
        if (!cancelled && j.user?.id) {
          await navigateByOnboarding(router);
          return;
        }
      } catch {
        /* ignore */
      }

      if (cancelled) return;

      if (isMiniProgramWebView()) {
        redirectMiniProgram("/pages/login/login", "reLaunch");
        setTimeout(() => {
          if (!cancelled) setHint("若未跳转，请关闭小程序后重新打开");
        }, 2500);
        return;
      }
      mpHardNavigate("/login");
    })();

    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-slate-50 px-6">
      <p className="text-center text-sm text-gray-500">{hint}</p>
    </main>
  );
}
