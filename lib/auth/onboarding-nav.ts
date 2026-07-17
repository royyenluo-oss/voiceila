"use client";

import { useRouter } from "next/navigation";
import { parseJsonResponse } from "@/lib/api/safe-json";
import { setCurrentStoreCookie } from "@/lib/store-session";
import { isMiniProgramWebView, mpHardNavigate } from "@/lib/miniprogram-bridge";

/** 登录/绑手机后按入驻状态跳转 */
export async function navigateByOnboarding(router: ReturnType<typeof useRouter>): Promise<void> {
  const res = await fetch("/api/auth/onboarding/status", { credentials: "include", cache: "no-store" });
  const j = await parseJsonResponse<{ path?: string; step?: string; storeCount?: number }>(res);
  const target = res.ok ? (j.path ?? "/store-select") : "/login";
  if (isMiniProgramWebView()) {
    mpHardNavigate(target);
    return;
  }
  router.replace(target);
  router.refresh();
}

export async function navigateByOnboardingPath(path?: string, router?: ReturnType<typeof useRouter>): Promise<string> {
  const target = path ?? "/store-select";
  if (isMiniProgramWebView()) {
    mpHardNavigate(target);
    return target;
  }
  if (router) {
    router.replace(target);
    router.refresh();
  }
  return target;
}

export function applyStoreCookieFromResponse(storeId?: string | null) {
  if (storeId) setCurrentStoreCookie(storeId);
}
