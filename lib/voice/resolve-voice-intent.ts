import { parseVoiceIntent } from "@/lib/voice/parse-voice-intent";
import type { VoiceIntent } from "@/lib/voice/types";

/** 优先 LLM 解析，失败则本地规则 */
export async function resolveVoiceIntent(asrText: string): Promise<{
  intent: VoiceIntent;
  source: "llm" | "rules";
}> {
  const trimmed = asrText.trim();
  if (!trimmed) {
    return { intent: { kind: "unknown", raw: "" }, source: "rules" };
  }

  try {
    const res = await fetch("/api/voice/parse-intent", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: trimmed }),
    });
    const j = (await res.json()) as {
      ok?: boolean;
      intent?: VoiceIntent;
      source?: "llm" | "rules";
    };
    if (res.ok && j.ok && j.intent) {
      return { intent: j.intent, source: j.source ?? "rules" };
    }
  } catch {
    /* fallback */
  }

  return { intent: parseVoiceIntent(trimmed), source: "rules" };
}
