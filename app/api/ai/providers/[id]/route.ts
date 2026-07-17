import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isPlatformAdminFromRequest } from "@/lib/auth/is-admin";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import {
  maskProviderCredentials,
  mergeExtraConfigOnUpdate,
  validateCredentials,
} from "@/lib/ai/credential-schema";
import { normalizeBaiduTtsFields } from "@/lib/ai/baidu-tts-voices";

function applyBaiduTtsNormalization(
  body: Record<string, unknown>,
  templateKey: string
): Record<string, unknown> {
  if (templateKey !== "baidu_tts") return body;
  const extra = (body.extra_config as Record<string, unknown>) ?? {};
  const normalized = normalizeBaiduTtsFields(String(body.model_name ?? ""), extra);
  return {
    ...body,
    model_name: normalized.model_name,
    extra_config: normalized.extra_config,
  };
}
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { getGlobalConfig } from "@/lib/ai/resolve-config";

type Ctx = { params: Promise<{ id: string }> };

async function canManageProvider(
  pool: ReturnType<typeof getPool>,
  req: NextRequest,
  providerId: string
): Promise<{ ok: boolean; error?: string }> {
  const admin = await isPlatformAdminFromRequest(req);
  const row = await pool.query(`SELECT merchant_id, is_system FROM ai_provider WHERE id = $1::uuid`, [providerId]);
  if (!row.rows[0]) return { ok: false, error: "服务商不存在" };
  const p = row.rows[0] as { merchant_id: string | null; is_system: boolean };
  if (admin) return { ok: true };
  const userId = await getSessionUserId(req);
  if (!userId) return { ok: false, error: "未登录" };
  const global = await getGlobalConfig(pool);
  if (global?.config_mode !== "merchant") return { ok: false, error: "当前为平台统一配置" };
  if (p.is_system || !p.merchant_id) return { ok: false, error: "不可编辑平台预装服务商" };
  const merchant = await getMerchantByOwner(pool, userId);
  if (!merchant || merchant.id !== p.merchant_id) return { ok: false, error: "无权操作" };
  return { ok: true };
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const pool = getPool();
  const gate = await canManageProvider(pool, req, id);
  if (!gate.ok) return jsonErr(gate.error ?? "无权操作", 403);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const existing = await pool.query(
    `SELECT api_key, extra_config, template_key, is_system FROM ai_provider WHERE id = $1::uuid`,
    [id]
  );
  if (!existing.rows[0]) return jsonErr("服务商不存在", 404);

  const prev = existing.rows[0] as { api_key: string; extra_config: Record<string, unknown>; template_key: string };
  let apiKey = String(body.api_key ?? "").trim();
  if (!apiKey || apiKey === "******") apiKey = String(prev.api_key ?? "");

  const templateKey = String(body.template_key ?? "").trim() || prev.template_key || "custom";
  body = applyBaiduTtsNormalization(body, templateKey);
  const mergedExtra = mergeExtraConfigOnUpdate(body.extra_config as Record<string, unknown>, prev.extra_config);
  if (templateKey === "baidu_tts") {
    const normalized = normalizeBaiduTtsFields(
      String(body.model_name ?? ""),
      mergedExtra
    );
    body.model_name = normalized.model_name;
    Object.assign(mergedExtra, normalized.extra_config);
  }
  const credErr = validateCredentials(templateKey, apiKey, mergedExtra);
  if (credErr) return jsonErr(credErr);

  const r = await pool.query(
    `UPDATE ai_provider SET
      name = COALESCE(NULLIF($2,''), name),
      provider_type = COALESCE(NULLIF($3,''), provider_type),
      version_tag = COALESCE($4, version_tag),
      template_key = COALESCE(NULLIF($5,''), template_key),
      api_url = COALESCE($6, api_url),
      api_key = $7,
      model_name = COALESCE($8, model_name),
      auth_type = COALESCE(NULLIF($9,''), auth_type),
      temperature = COALESCE($10, temperature),
      ocr_prompt = COALESCE($11, ocr_prompt),
      struct_prompt = COALESCE($12, struct_prompt),
      extra_config = COALESCE($13::jsonb, extra_config),
      is_enabled = COALESCE($14, is_enabled),
      updated_at = now()
    WHERE id = $1::uuid RETURNING *`,
    [
      id,
      String(body.name ?? "").trim(),
      String(body.provider_type ?? "").trim(),
      body.version_tag != null ? String(body.version_tag) : null,
      String(body.template_key ?? "").trim(),
      body.api_url != null ? String(body.api_url) : null,
      apiKey,
      body.model_name != null ? String(body.model_name) : null,
      String(body.auth_type ?? "").trim(),
      body.temperature != null ? Number(body.temperature) : null,
      body.ocr_prompt != null ? String(body.ocr_prompt) : null,
      body.struct_prompt != null ? String(body.struct_prompt) : null,
      JSON.stringify(mergedExtra),
      body.is_enabled != null ? Boolean(body.is_enabled) : null,
    ]
  );
  const admin = await isPlatformAdminFromRequest(req);
  const row = r.rows[0] as { api_key?: string; extra_config?: Record<string, unknown> };
  return jsonOk({ provider: maskProviderCredentials(row, admin) });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const pool = getPool();
  const gate = await canManageProvider(pool, req, id);
  if (!gate.ok) return jsonErr(gate.error ?? "无权操作", 403);

  const row = await pool.query(`SELECT is_system FROM ai_provider WHERE id = $1::uuid`, [id]);
  if (!row.rows[0]) return jsonErr("服务商不存在", 404);
  if ((row.rows[0] as { is_system: boolean }).is_system) return jsonErr("系统预装服务商不可删除", 400);

  await pool.query(`DELETE FROM ai_provider WHERE id = $1::uuid`, [id]);
  return jsonOk({});
}
