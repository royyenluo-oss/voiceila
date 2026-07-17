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

    function onPageShow(e: PageTransitionEvent) {
      if (e.persisted) void consume();
    }
    function onFocus() {
      void consume();
    }
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 挂载时消费选点结果
  }, []);
}
