import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { isAdminPortalLoggedIn } from "@/lib/auth/admin-session";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { resolveEffectiveEngines, resolveEffectiveTts } from "@/lib/ai/resolve-config";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  const adminLoggedIn = await isAdminPortalLoggedIn(req);
  if (!userId && !adminLoggedIn) return jsonErr("未登录", 401);

  const pool = getPool();
  if (adminLoggedIn) {
    const global = await pool.query(
      `SELECT ocr_provider_id, llm_provider_id, tts_provider_id, asr_provider_id FROM ai_global_config WHERE id = 1`
    );
    const row = global.rows[0] as {
      ocr_provider_id?: string;
      llm_provider_id?: string;
      tts_provider_id?: string;
      asr_provider_id?: string;
    } | undefined;
    return jsonOk({
      ocrEngineId: row?.ocr_provider_id ?? null,
      llmEngineId: row?.llm_provider_id ?? null,
      ttsEngineId: row?.tts_provider_id ?? null,
      asrEngineId: row?.asr_provider_id ?? null,
      ocrEngineName: "平台配置",
      llmEngineName: "平台配置",
      ttsEngineName: "平台配置",
      asrEngineName: "平台配置",
    });
  }

  const merchant = userId ? await getMerchantByOwner(pool, userId) : null;
  const tts = await resolveEffectiveTts(pool, merchant?.id ?? null);
  try {
    const engines = await resolveEffectiveEngines(pool, merchant?.id ?? null);
    return jsonOk({
      ocrEngineId: engines.ocr.id,
      llmEngineId: engines.llm.id,
      ttsEngineId: tts?.id ?? null,
      asrEngineId: engines.asr?.id ?? null,
      ocrEngineName: engines.ocr.name,
      llmEngineName: engines.llm.name,
      ttsEngineName: tts?.name ?? "",
      asrEngineName: engines.asr?.name ?? "",
      asrInteractionMode: engines.asr?.extra_config?.interaction_mode ?? "batch",
      configMode: engines.configMode,
    });
  } catch (e) {
    return jsonOk({
      ocrEngineId: null,
      llmEngineId: null,
      ttsEngineId: tts?.id ?? null,
      asrEngineId: null,
      ocrEngineName: "",
      llmEngineName: "",
      ttsEngineName: tts?.name ?? "",
      asrEngineName: "",
      error: e instanceof Error ? e.message : "未配置引擎",
    });
  }
}
