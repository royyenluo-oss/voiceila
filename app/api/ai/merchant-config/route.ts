import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getGlobalConfig, listProviders } from "@/lib/ai/resolve-config";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant) return jsonErr("商户不存在", 404);

  const global = await getGlobalConfig(pool);
  const mc = await pool.query(`SELECT * FROM merchant_ai_config WHERE merchant_id = $1::uuid`, [merchant.id]);
  const allowedOcr = await listProviders(pool, "ocr", true);
  const allowedLlm = await listProviders(pool, "llm", true);
  const allowedTts = await listProviders(pool, "tts", true);
  const allowedAsr = await listProviders(pool, "asr", true);
  const ocrIds = new Set(global?.merchant_allowed_ocr_ids ?? []);
  const llmIds = new Set(global?.merchant_allowed_llm_ids ?? []);
  const ttsIds = new Set(global?.merchant_allowed_tts_ids ?? []);
  const asrIds = new Set(global?.merchant_allowed_asr_ids ?? []);

  return jsonOk({
    configMode: global?.config_mode ?? "platform",
    merchantConfig: mc.rows[0] ?? null,
    allowedOcr: allowedOcr.filter((p) => ocrIds.size === 0 || ocrIds.has(p.id)),
    allowedLlm: allowedLlm.filter((p) => llmIds.size === 0 || llmIds.has(p.id)),
    allowedTts: allowedTts.filter((p) => ttsIds.size === 0 || ttsIds.has(p.id)),
    allowedAsr: allowedAsr.filter((p) => asrIds.size === 0 || asrIds.has(p.id)),
  });
}

export async function PUT(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);
  const pool = getPool();
  const global = await getGlobalConfig(pool);
  if (global?.config_mode !== "merchant") return jsonErr("当前为平台统一配置模式，商户不可自行选择引擎", 403);

  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant) return jsonErr("商户不存在", 404);

  let body: { ocr_provider_id?: string; llm_provider_id?: string; tts_provider_id?: string; asr_provider_id?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const ocrId = body.ocr_provider_id ? String(body.ocr_provider_id) : null;
  const llmId = body.llm_provider_id ? String(body.llm_provider_id) : null;
  const ttsId = body.tts_provider_id ? String(body.tts_provider_id) : null;
  const asrId = body.asr_provider_id ? String(body.asr_provider_id) : null;
  const allowedOcr = new Set(global?.merchant_allowed_ocr_ids ?? []);
  const allowedLlm = new Set(global?.merchant_allowed_llm_ids ?? []);
  const allowedTts = new Set(global?.merchant_allowed_tts_ids ?? []);
  const allowedAsr = new Set(global?.merchant_allowed_asr_ids ?? []);

  if (ocrId) {
    if (allowedOcr.size && !allowedOcr.has(ocrId)) return jsonErr("所选 OCR 不在授权范围内");
    const o = await pool.query(`SELECT provider_type FROM ai_provider WHERE id = $1::uuid AND is_enabled`, [ocrId]);
    if (!o.rows[0] || (o.rows[0] as { provider_type: string }).provider_type !== "ocr") {
      return jsonErr("请选择有效的 OCR 引擎");
    }
  }
  if (llmId) {
    if (allowedLlm.size && !allowedLlm.has(llmId)) return jsonErr("所选 LLM 不在授权范围内");
    const l = await pool.query(`SELECT provider_type FROM ai_provider WHERE id = $1::uuid AND is_enabled`, [llmId]);
    if (!l.rows[0] || (l.rows[0] as { provider_type: string }).provider_type !== "llm") {
      return jsonErr("请选择有效的结构化引擎");
    }
  }
  if (ttsId) {
    if (allowedTts.size && !allowedTts.has(ttsId)) return jsonErr("所选 TTS 不在授权范围内");
    const t = await pool.query(`SELECT provider_type FROM ai_provider WHERE id = $1::uuid AND is_enabled`, [ttsId]);
    if (!t.rows[0] || (t.rows[0] as { provider_type: string }).provider_type !== "tts") {
      return jsonErr("请选择有效的语音合成引擎");
    }
  }
  if (asrId) {
    if (allowedAsr.size && !allowedAsr.has(asrId)) return jsonErr("所选 ASR 不在授权范围内");
    const a = await pool.query(`SELECT provider_type FROM ai_provider WHERE id = $1::uuid AND is_enabled`, [asrId]);
    if (!a.rows[0] || (a.rows[0] as { provider_type: string }).provider_type !== "asr") {
      return jsonErr("请选择有效的语音识别引擎");
    }
  }

  await pool.query(
    `INSERT INTO merchant_ai_config (merchant_id, ocr_provider_id, llm_provider_id, tts_provider_id, asr_provider_id, updated_at)
     VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, now())
     ON CONFLICT (merchant_id) DO UPDATE SET
       ocr_provider_id = EXCLUDED.ocr_provider_id,
       llm_provider_id = EXCLUDED.llm_provider_id,
       tts_provider_id = EXCLUDED.tts_provider_id,
       asr_provider_id = EXCLUDED.asr_provider_id,
       updated_at = now()`,
    [merchant.id, ocrId, llmId, ttsId, asrId]
  );
  return jsonOk({});
}
