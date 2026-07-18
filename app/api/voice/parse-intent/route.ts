import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { invokeLlmWithFailover } from "@/lib/ai/engine-failover";
import { Deadline } from "@/lib/platform/deadline";
import { enforcePaidServiceGate } from "@/lib/ai/cost-gate";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { parseVoiceIntent } from "@/lib/voice/parse-voice-intent";
import { parseVoiceIntentFromLlmText } from "@/lib/voice/parse-voice-intent-from-llm";
import {
  VOICE_INTENT_SYSTEM_PROMPT,
  buildVoiceIntentUserPrompt,
} from "@/lib/voice/voice-intent-prompt";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: { text?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const text = String(body.text ?? "").trim();
  if (!text) return jsonErr("缺少 text");

  const voiceGate = await enforcePaidServiceGate({ req, userId, service: "voice-intent" });
  if (voiceGate) return voiceGate;

  const rulesIntent = parseVoiceIntent(text);

  try {
    const pool = getPool();
    const merchant = await getMerchantByOwner(pool, userId);
    const llmOut = await invokeLlmWithFailover(
      pool,
      merchant?.id ?? null,
      () => ({
        system: VOICE_INTENT_SYSTEM_PROMPT,
        user: buildVoiceIntentUserPrompt(text),
      }),
      Deadline.after(12_000)
    );

    const llmIntent = parseVoiceIntentFromLlmText(llmOut.result, text);
    if (llmIntent && llmIntent.kind !== "unknown") {
      return jsonOk({ intent: llmIntent, source: "llm" as const });
    }
  } catch {
    /* 降级规则解析 */
  }

  return jsonOk({ intent: rulesIntent, source: "rules" as const });
}
