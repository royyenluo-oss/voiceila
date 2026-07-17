import { cookies } from "next/headers";
import { getServerSessionUserId } from "@/lib/auth/server-session";
import { getPool } from "@/lib/db/pool";
import { resolveOnboardingState, resolvePostLoginPath, type OnboardingStep } from "@/lib/auth/onboarding";
import { STORE_COOKIE_KEY } from "@/lib/store-session";

export type OnboardingGateSnapshot = {
  authenticated: boolean;
  step: OnboardingStep | null;
  storeCount: number;
  path: string;
  hasStoreCookie: boolean;
};

/** 服务端计算入驻/选店状态（小程序 web-view 勿依赖 client fetch + document.cookie） */
export async function getOnboardingGateSnapshot(): Promise<OnboardingGateSnapshot> {
  const userId = await getServerSessionUserId();
  if (!userId) {
    return {
      authenticated: false,
      step: null,
      storeCount: 0,
      path: "/login",
      hasStoreCookie: false,
    };
  }

  const pool = getPool();
  const state = await resolveOnboardingState(pool, userId);
  const cookieStore = await cookies();
  const hasStoreCookie = Boolean(cookieStore.get(STORE_COOKIE_KEY)?.value?.trim());
  const path = resolvePostLoginPath(state, hasStoreCookie);

  return {
    authenticated: true,
    step: state.step,
    storeCount: state.storeCount,
    path,
    hasStoreCookie,
  };
}
