import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isPlatformAdminFromRequest } from "@/lib/auth/is-admin";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getGlobalConfig, listProviders } from "@/lib/ai/resolve-config";
import { maskProviderCredentials } from "@/lib/ai/credential-schema";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  const admin = await isPlatformAdminFromRequest(req);
  if (!userId && !admin) return jsonErr("未登录", 401);
  const pool = getPool();
  const global = await getGlobalConfig(pool);
  const providers = (await listProviders(pool)).map((p) => maskProviderCredentials(p, admin));
  return jsonOk({ global, providers, isAdmin: admin });
}

export async function PUT(req: NextRequest) {
  if (!(await isPlatformAdminFromRequest(req))) return jsonErr("仅超级管理员可修改全局 AI 配置", 403);
  const pool = getPool();

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const ocrId = body.ocr_provider_id ? String(body.ocr_provider_id) : null;
  const llmId = body.llm_provider_id ? String(body.llm_provider_id) : null;
  const ttsId = body.tts_provider_id ? String(body.tts_provider_id) : null;
  const asrId = body.asr_provider_id ? String(body.asr_provider_id) : null;

  if (ocrId) {
    const o = await pool.query(`SELECT provider_type, is_enabled FROM ai_provider WHERE id = $1::uuid`, [ocrId]);
    if (!o.rows[0] || (o.rows[0] as { provider_type: string }).provider_type !== "ocr") {
      return jsonErr("OCR 引擎必须选择 OCR 类型且已配置的服务商");
    }
    if (!(o.rows[0] as { is_enabled: boolean }).is_enabled) return jsonErr("所选 OCR 引擎未启用");
  }
  if (llmId) {
    const l = await pool.query(`SELECT provider_type, is_enabled FROM ai_provider WHERE id = $1::uuid`, [llmId]);
    if (!l.rows[0] || (l.rows[0] as { provider_type: string }).provider_type !== "llm") {
      return jsonErr("结构化引擎必须选择 LLM 类型且已配置的服务商");
    }
    if (!(l.rows[0] as { is_enabled: boolean }).is_enabled) return jsonErr("所选 LLM 引擎未启用");
  }
  if (ttsId) {
    const t = await pool.query(`SELECT provider_type, is_enabled FROM ai_provider WHERE id = $1::uuid`, [ttsId]);
    if (!t.rows[0] || (t.rows[0] as { provider_type: string }).provider_type !== "tts") {
      return jsonErr("语音合成引擎必须选择 TTS 类型且已配置的服务商");
    }
    if (!(t.rows[0] as { is_enabled: boolean }).is_enabled) return jsonErr("所选 TTS 引擎未启用");
  }
  if (asrId) {
    const a = await pool.query(`SELECT provider_type, is_enabled FROM ai_provider WHERE id = $1::uuid`, [asrId]);
    if (!a.rows[0] || (a.rows[0] as { provider_type: string }).provider_type !== "asr") {
      return jsonErr("语音识别引擎必须选择 ASR 类型且已配置的服务商");
    }
    if (!(a.rows[0] as { is_enabled: boolean }).is_enabled) return jsonErr("所选 ASR 引擎未启用");
  }

  const mode = body.config_mode === "merchant" ? "merchant" : "platform";
  const allowedOcr = Array.isArray(body.merchant_allowed_ocr_ids) ? body.merchant_allowed_ocr_ids : null;
  const allowedLlm = Array.isArray(body.merchant_allowed_llm_ids) ? body.merchant_allowed_llm_ids : null;
  const allowedTts = Array.isArray(body.merchant_allowed_tts_ids) ? body.merchant_allowed_tts_ids : null;
  const allowedAsr = Array.isArray(body.merchant_allowed_asr_ids) ? body.merchant_allowed_asr_ids : null;
  const autoFailover =
    body.auto_failover_enabled === undefined ? null : Boolean(body.auto_failover_enabled);

  await pool.query(
    `UPDATE ai_global_config SET
      ocr_provider_id = COALESCE($1::uuid, ocr_provider_id),
      llm_provider_id = COALESCE($2::uuid, llm_provider_id),
      tts_provider_id = COALESCE($3::uuid, tts_provider_id),
      asr_provider_id = COALESCE($4::uuid, asr_provider_id),
      config_mode = COALESCE($5, config_mode),
      merchant_allowed_ocr_ids = COALESCE($6::uuid[], merchant_allowed_ocr_ids),
      merchant_allowed_llm_ids = COALESCE($7::uuid[], merchant_allowed_llm_ids),
      merchant_allowed_tts_ids = COALESCE($8::uuid[], merchant_allowed_tts_ids),
      merchant_allowed_asr_ids = COALESCE($9::uuid[], merchant_allowed_asr_ids),
      auto_failover_enabled = COALESCE($10, auto_failover_enabled),
      updated_at = now()
    WHERE id = 1`,
    [ocrId, llmId, ttsId, asrId, mode, allowedOcr, allowedLlm, allowedTts, allowedAsr, autoFailover]
  );

  const global = await getGlobalConfig(pool);
  return jsonOk({ global });
}
