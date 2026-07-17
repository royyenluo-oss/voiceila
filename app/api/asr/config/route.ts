import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { resolveEffectiveAsr } from "@/lib/ai/resolve-config";
import { buildEffectiveAsrConfig } from "@/lib/ai/asr-provider";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

/** H5 语音：当前 ASR 引擎与交互模式 */
export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  const asr = await resolveEffectiveAsr(pool, merchant?.id ?? null);
  if (!asr) {
    return jsonOk({
      configured: false,
      interactionMode: "batch" as const,
      templateKey: null,
      providerName: null,
    });
  }

  const cfg = buildEffectiveAsrConfig(asr);
  return jsonOk({
    configured: true,
    interactionMode: cfg.interactionMode,
    templateKey: cfg.templateKey,
    providerName: asr.name,
    language: cfg.language,
    accent: cfg.accent,
    realtime: cfg.interactionMode === "realtime",
  });
}
