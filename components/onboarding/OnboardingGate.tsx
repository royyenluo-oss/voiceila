"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isMerchantAppReady, onOnboardingTarget } from "@/lib/auth/onboarding-gate-utils";
import type { OnboardingGateSnapshot } from "@/lib/auth/onboarding-gate-server";
import { merchantNavigate } from "@/lib/miniprogram-bridge";

/** 进入业务系统前校验入驻状态；快照由服务端注入，避免 web-view 内 fetch 卡死 */
export function OnboardingGate({
  snapshot,
  children,
}: {
  snapshot: OnboardingGateSnapshot;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const onTarget = onOnboardingTarget(snapshot, pathname);

  useEffect(() => {
    if (onTarget) return;
    if (!snapshot.authenticated) {
      merchantNavigate("/login", router);
      return;
    }
    if (!isMerchantAppReady(snapshot) && snapshot.path !== pathname) {
      merchantNavigate(snapshot.path, router);
    }
  }, [onTarget, pathname, router, snapshot]);

  if (!onTarget) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-[#fff8f5]">
        <p className="text-sm text-gray-500">正在验证账号…</p>
      </main>
    );
  }

  return <>{children}</>;
}
