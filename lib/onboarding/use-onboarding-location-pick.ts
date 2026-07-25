"use client";

import { useEffect } from "react";
import {
  clearOnboardingH5Tab,
  consumeAllLocationPicks,
  ONBOARDING_H5_TAB_CREATE,
  readOnboardingH5Tab,
} from "@/lib/onboarding/pick-session";
import type { PickedLocation } from "@/lib/onboarding/picked-location";

/** 从选点页返回时：恢复 Tab + 回填省市区与详细地址 */
export function useOnboardingLocationPick(opts: {
  onPick: (location: PickedLocation, detail: string) => void;
  restoreCreateTab?: () => void;
}) {
  useEffect(() => {
    let cancelled = false;

    async function consume() {
      const savedTab = readOnboardingH5Tab();
      if (savedTab === ONBOARDING_H5_TAB_CREATE) {
        opts.restoreCreateTab?.();
        clearOnboardingH5Tab();
      }

      const picked = await consumeAllLocationPicks();
      if (cancelled || !picked) return;
      opts.onPick(picked.location, picked.detail);
      opts.restoreCreateTab?.();
    }

    void consume();

    /** 小程序从原生选点页 navigateBack 时，常不触发 pageshow；用可见性 + 短轮询兜底 */
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    function startMpPoll() {
      if (pollTimer) return;
      let n = 0;
      pollTimer = setInterval(() => {
        n += 1;
        void consume();
        if (n >= 15 && pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
      }, 400);
    }
    try {
      if (sessionStorage.getItem("voiceila_mp_loc_pick_id")) startMpPoll();
    } catch {
      /* ignore */
    }

    function onPageShow(e: PageTransitionEvent) {
      if (e.persisted) void consume();
    }
    function onFocus() {
      void consume();
    }
    function onVisibility() {
      if (document.visibilityState === "visible") {
        void consume();
        startMpPoll();
      }
    }
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 挂载时消费选点结果
  }, []);
}
