"use client";

import { useEffect } from "react";
import { registerH5VoicePageHandler } from "@/lib/voice/h5-voice-registry";
import type { VoiceIntent } from "@/lib/voice/types";

type Deps = {
  onVoiceInbound: (intent: Extract<VoiceIntent, { kind: "inbound_add" }>) => string;
};

export function useRegisterH5InboundVoice(deps: Deps) {
  const { onVoiceInbound } = deps;
  useEffect(() => {
    return registerH5VoicePageHandler("inbound", async (intent: VoiceIntent) => {
      if (intent.kind !== "inbound_add") return "当前页面不支持该指令";
      return onVoiceInbound(intent);
    });
  }, [onVoiceInbound]);
}
