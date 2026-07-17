"use client";

import { useEffect } from "react";
import { registerH5VoicePageHandler } from "@/lib/voice/h5-voice-registry";
import { formatDataQueryReply } from "@/lib/voice/format-data-reply";
import type { VoiceIntent } from "@/lib/voice/types";
import type { AnalyticsSummary } from "@/lib/analytics/store-summary";

type Deps = {
  storeId: string | null;
};

export function useRegisterH5AnalyticsVoice({ storeId }: Deps) {
  useEffect(() => {
    return registerH5VoicePageHandler("analytics", async (intent: VoiceIntent) => {
      if (intent.kind !== "data_query") return "当前页面不支持该指令";
      if (!storeId) return "请先选择门店";

      const res = await fetch(
        `/api/analytics/summary?storeId=${encodeURIComponent(storeId)}&range=30`,
        { credentials: "include" }
      );
      const j = (await res.json()) as { ok?: boolean; summary?: AnalyticsSummary; message?: string };
      if (!res.ok || !j.ok || !j.summary) return j.message ?? "获取数据失败";
      return formatDataQueryReply(intent, j.summary);
    });
  }, [storeId]);
}
