import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isPlatformAdminFromRequest } from "@/lib/auth/is-admin";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getGlobalConfig, listProviders } from "@/lib/ai/resolve-config";
import { maskProviderCredentials } from "@/lib/ai/credential-schema";

export async function GET(req: NextRequest) {
  const userId = getSessionUserId(req);
  const admin = isPlatformAdminFromRequest(req);
  if (!userId && !admin) return jsonErr("未登录", 401);
  const pool = getPool();
  const global = await getGlobalConfig(pool);
  const providers = (await listProviders(pool)).map((p) => maskProviderCredentials(p, admin));
  return jsonOk({ global, providers, isAdmin: admin });
}

export async function PUT(req: NextRequest) {
  if (!isPlatformAdminFromRequest(req)) return jsonErr("仅超级管理员可修改全局 AI 配置", 403);
  const pool = getPool();

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const ocrId = body.ocr_provider_id ? String(body.ocr_provider_id) : null;
  const llmId = body.llm_provider_id ? String(body.llm_provider_id) : null;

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

  const mode = body.config_mode === "merchant" ? "merchant" : "platform";
  const allowedOcr = Array.isArray(body.merchant_allowed_ocr_ids) ? body.merchant_allowed_ocr_ids : null;
  const allowedLlm = Array.isArray(body.merchant_allowed_llm_ids) ? body.merchant_allowed_llm_ids : null;

  await pool.query(
    `UPDATE ai_global_config SET
      ocr_provider_id = COALESCE($1::uuid, ocr_provider_id),
      llm_provider_id = COALESCE($2::uuid, llm_provider_id),
      config_mode = COALESCE($3, config_mode),
      merchant_allowed_ocr_ids = COALESCE($4::uuid[], merchant_allowed_ocr_ids),
      merchant_allowed_llm_ids = COALESCE($5::uuid[], merchant_allowed_llm_ids),
      updated_at = now()
    WHERE id = 1`,
    [ocrId, llmId, mode, allowedOcr, allowedLlm]
  );

  const global = await getGlobalConfig(pool);
  return jsonOk({ global });
}
