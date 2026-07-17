import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isPlatformAdminFromRequest } from "@/lib/auth/is-admin";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { getGlobalConfig, listProviders } from "@/lib/ai/resolve-config";
import { DEFAULT_OCR_PROMPT, DEFAULT_STRUCT_PROMPT } from "@/lib/ai/templates";
import { maskProviderCredentials, validateCredentials } from "@/lib/ai/credential-schema";
import { normalizeBaiduTtsFields } from "@/lib/ai/baidu-tts-voices";

function applyBaiduTtsNormalization(body: Record<string, unknown>): Record<string, unknown> {
  const templateKey = String(body.template_key ?? "").trim();
  if (templateKey !== "baidu_tts") return body;
  const extra = (body.extra_config as Record<string, unknown>) ?? {};
  const normalized = normalizeBaiduTtsFields(String(body.model_name ?? ""), extra);
  return {
    ...body,
    model_name: normalized.model_name,
    extra_config: normalized.extra_config,
  };
}

async function listVisibleProviders(pool: ReturnType<typeof getPool>, merchantId: string | null, type?: "ocr" | "llm" | "tts", enabledOnly = false) {
  const all = await listProviders(pool, type, enabledOnly);
  if (!merchantId) return all.filter((p) => !(p as { merchant_id?: string }).merchant_id);
  return all.filter((p) => {
    const mid = (p as { merchant_id?: string | null }).merchant_id;
    return !mid || mid === merchantId;
  });
}

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  const admin = await isPlatformAdminFromRequest(req);
  if (!userId && !admin) return jsonErr("未登录", 401);

  const pool = getPool();
  const type = req.nextUrl.searchParams.get("type");
  const enabledOnly = req.nextUrl.searchParams.get("enabled") === "1";
  const merchant = userId ? await getMerchantByOwner(pool, userId) : null;
  const list = await listVisibleProviders(
    pool,
    merchant?.id ?? null,
    type === "ocr" || type === "llm" || type === "tts" ? type : undefined,
    enabledOnly
  );
  const masked = list.map((p) => maskProviderCredentials(p, admin));
  return jsonOk({ providers: masked, isAdmin: admin });
}

export async function POST(req: NextRequest) {
  const pool = getPool();
  const admin = await isPlatformAdminFromRequest(req);
  const userId = await getSessionUserId(req);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  let merchantId: string | null = null;
  if (admin) {
    /* platform provider */
  } else if (userId) {
    const global = await getGlobalConfig(pool);
    if (global?.config_mode !== "merchant") return jsonErr("当前为平台统一配置，不可新增服务商", 403);
    const merchant = await getMerchantByOwner(pool, userId);
    if (!merchant) return jsonErr("商户不存在", 404);
    merchantId = merchant.id;
  } else {
    return jsonErr("未登录", 401);
  }

  const name = String(body.name ?? "").trim();
  const providerType = String(body.provider_type ?? "");
  if (!name) return jsonErr("服务商名称不能为空");
  if (providerType !== "ocr" && providerType !== "llm" && providerType !== "tts") {
    return jsonErr("类型必须为 OCR、LLM 或 TTS");
  }

  const templateKey = String(body.template_key ?? "custom").trim();
  body = applyBaiduTtsNormalization(body);
  const apiKey = String(body.api_key ?? "").trim();
  const extra = (body.extra_config as Record<string, unknown>) ?? {};
  const credErr = validateCredentials(templateKey, apiKey, extra);
  if (credErr) return jsonErr(credErr);

  const r = await pool.query(
    `INSERT INTO ai_provider (
      name, provider_type, version_tag, template_key, api_url, api_key, model_name,
      auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, sort_order, merchant_id
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15::uuid)
    RETURNING *`,
    [
      name,
      providerType,
      String(body.version_tag ?? "").trim(),
      templateKey,
      String(body.api_url ?? "").trim(),
      apiKey,
      String(body.model_name ?? "").trim(),
      String(body.auth_type ?? "bearer"),
      Number(body.temperature ?? 0.1),
      String(body.ocr_prompt ?? DEFAULT_OCR_PROMPT),
      String(body.struct_prompt ?? DEFAULT_STRUCT_PROMPT),
      JSON.stringify(extra),
      body.is_enabled !== false,
      Number(body.sort_order ?? 99),
      merchantId,
    ]
  );
  const row = r.rows[0] as { api_key?: string; extra_config?: Record<string, unknown> };
  return jsonOk({ provider: maskProviderCredentials(row, admin) });
}
