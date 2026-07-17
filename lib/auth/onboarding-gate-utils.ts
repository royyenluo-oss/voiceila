import type { OnboardingGateSnapshot } from "@/lib/auth/onboarding-gate-server";

/** 已完成入驻与选店，可浏览商户端任意业务页（不限于 /dashboard） */
export function isMerchantAppReady(snapshot: OnboardingGateSnapshot): boolean {
  return snapshot.authenticated && snapshot.path === "/dashboard";
}

export function onOnboardingTarget(snapshot: OnboardingGateSnapshot, pathname: string): boolean {
  if (!snapshot.authenticated) return false;
  if (isMerchantAppReady(snapshot)) return true;
  return pathname === snapshot.path || pathname.startsWith(`${snapshot.path}/`);
}
