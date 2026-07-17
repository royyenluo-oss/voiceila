"use client";

import { useEffect } from "react";
import { registerH5VoicePageHandler } from "@/lib/voice/h5-voice-registry";
import type { VoiceIntent } from "@/lib/voice/types";

type Deps = {
  storeId: string | null;
  setSearchInput: (v: string) => void;
  setSearchMode: (v: boolean) => void;
};

export function useRegisterH5SalesVoice(deps: Deps) {
  const { storeId, setSearchInput, setSearchMode } = deps;

  useEffect(() => {
    return registerH5VoicePageHandler("sales", async (intent: VoiceIntent) => {
      if (intent.kind !== "sales_order") return "当前页面不支持该指令";
      if (!storeId) return "请先选择门店";

      const keyword = intent.query.trim();
      if (!keyword) return "未识别到商品名称，请再说一次";

      setSearchInput(keyword);
      setSearchMode(true);

      const qtyTip = intent.qty > 1 ? `（数量 ${intent.qty} 件，请自行选择规格）` : "";
      const colorTip = intent.color ? `，颜色 ${intent.color}` : "";
      const sizeTip = intent.size ? `，尺码 ${intent.size}` : "";
      return `已搜索「${keyword}」${qtyTip}${colorTip}${sizeTip}，请在列表中选择`;
    });
  }, [setSearchInput, setSearchMode, storeId]);
}
