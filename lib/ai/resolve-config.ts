import type { Pool } from "pg";
import type { AiGlobalConfigRow, AiProviderRow, EffectiveAiEngines } from "./types";
import { pickUsableAsrProvider } from "./asr-provider";

function mapProvider(row: Record<string, unknown>): AiProviderRow {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    provider_type: row.provider_type as AiProviderRow["provider_type"],
    version_tag: String(row.version_tag ?? ""),
    template_key: String(row.template_key ?? "custom"),
    api_url: String(row.api_url ?? ""),
    api_key: String(row.api_key ?? ""),
    model_name: String(row.model_name ?? ""),
    auth_type: row.auth_type as AiProviderRow["auth_type"],
    temperature: Number(row.temperature ?? 0.1),
    ocr_prompt: String(row.ocr_prompt ?? ""),
    struct_prompt: String(row.struct_prompt ?? ""),
    extra_config: (row.extra_config as Record<string, unknown>) ?? {},
    is_enabled: row.is_enabled !== false,
    is_system: row.is_system === true,
    sort_order: Number(row.sort_order ?? 0),
    merchant_id: row.merchant_id ? String(row.merchant_id) : null,
  };
}

async function loadProvider(pool: Pool, id: string | null): Promise<AiProviderRow | null> {
  if (!id) return null;
  const r = await pool.query(`SELECT * FROM ai_provider WHERE id = $1::uuid AND is_enabled = true`, [id]);
  if (!r.rows[0]) return null;
  return mapProvider(r.rows[0] as Record<string, unknown>);
}

async function resolvePrimaryIds(
  pool: Pool,
  merchantId: string | null,
  global: AiGlobalConfigRow
): Promise<{ ocrId: string | null; llmId: string | null; ttsId: string | null; asrId: string | null }> {
  let ocrId = global.ocr_provider_id;
  let llmId = global.llm_provider_id;
  let ttsId = global.tts_provider_id;
  let asrId = global.asr_provider_id;

  if (global.config_mode === "merchant" && merchantId) {
    const mc = await pool.query(
      `SELECT ocr_provider_id, llm_provider_id, tts_provider_id, asr_provider_id FROM merchant_ai_config WHERE merchant_id = $1::uuid`,
      [merchantId]
    );
    if (mc.rows[0]) {
      const row = mc.rows[0] as {
        ocr_provider_id?: string;
        llm_provider_id?: string;
        tts_provider_id?: string;
        asr_provider_id?: string;
      };
      if (row.ocr_provider_id) ocrId = String(row.ocr_provider_id);
      if (row.llm_provider_id) llmId = String(row.llm_provider_id);
      if (row.tts_provider_id) ttsId = String(row.tts_provider_id);
      if (row.asr_provider_id) asrId = String(row.asr_provider_id);
    }
  }

  return { ocrId, llmId, ttsId, asrId };
}

export async function getGlobalConfig(pool: Pool): Promise<AiGlobalConfigRow | null> {
  const r = await pool.query(`SELECT * FROM ai_global_config WHERE id = 1`);
  if (!r.rows[0]) return null;
  const row = r.rows[0] as Record<string, unknown>;
  return {
    id: 1,
    ocr_provider_id: row.ocr_provider_id ? String(row.ocr_provider_id) : null,
    llm_provider_id: row.llm_provider_id ? String(row.llm_provider_id) : null,
    tts_provider_id: row.tts_provider_id ? String(row.tts_provider_id) : null,
    asr_provider_id: row.asr_provider_id ? String(row.asr_provider_id) : null,
    config_mode: (row.config_mode as AiGlobalConfigRow["config_mode"]) ?? "platform",
    merchant_allowed_ocr_ids: (row.merchant_allowed_ocr_ids as string[]) ?? [],
    merchant_allowed_llm_ids: (row.merchant_allowed_llm_ids as string[]) ?? [],
    merchant_allowed_tts_ids: (row.merchant_allowed_tts_ids as string[]) ?? [],
    merchant_allowed_asr_ids: (row.merchant_allowed_asr_ids as string[]) ?? [],
    auto_failover_enabled: row.auto_failover_enabled === true,
  };
}

export async function resolveEffectiveTts(pool: Pool, merchantId: string | null): Promise<AiProviderRow | null> {
  const global = await getGlobalConfig(pool);
  if (!global) return null;
  const { ttsId } = await resolvePrimaryIds(pool, merchantId, global);
  if (!ttsId) return null;
  const tts = await loadProvider(pool, ttsId);
  if (!tts || tts.provider_type !== "tts") return null;
  return tts;
}

export async function resolveEffectiveAsr(pool: Pool, merchantId: string | null): Promise<AiProviderRow | null> {
  const global = await getGlobalConfig(pool);
  if (!global) return null;
  const { asrId, ttsId } = await resolvePrimaryIds(pool, merchantId, global);
  const primary = await loadProvider(pool, asrId);

  const altRes = await pool.query(
    `SELECT * FROM ai_provider
     WHERE provider_type = 'asr' AND is_enabled = true
     ORDER BY sort_order ASC, created_at ASC`
  );
  const alternatives = altRes.rows.map((row) => mapProvider(row as Record<string, unknown>));

  let baiduTts: AiProviderRow | null = null;
  if (ttsId) {
    const tts = await loadProvider(pool, ttsId);
    if (tts && tts.template_key === "baidu_tts") baiduTts = tts;
  }

  return pickUsableAsrProvider(primary, alternatives, baiduTts);
}

export async function resolveEffectiveEngines(pool: Pool, merchantId: string | null): Promise<EffectiveAiEngines> {
  const global = await getGlobalConfig(pool);
  if (!global) throw new Error("AI 全局配置未初始化，请执行 merchant-ai-migration.sql");

  const { ocrId, llmId, ttsId, asrId } = await resolvePrimaryIds(pool, merchantId, global);

  const ocr = await loadProvider(pool, ocrId);
  const llm = await loadProvider(pool, llmId);
  if (!ocr || ocr.provider_type !== "ocr") throw new Error("未配置可用的 OCR 引擎");
  if (!llm || llm.provider_type !== "llm") throw new Error("未配置可用的结构化 LLM 引擎");

  let tts: AiProviderRow | null = null;
  if (ttsId) {
    const row = await loadProvider(pool, ttsId);
    if (row && row.provider_type === "tts") tts = row;
  }

  const asr = await resolveEffectiveAsr(pool, merchantId);

  return { ocr, llm, tts, asr, configMode: global.config_mode };
}

export async function listProviders(pool: Pool, type?: "ocr" | "llm" | "tts" | "asr", enabledOnly = false) {
  const clauses: string[] = [];
  const vals: unknown[] = [];
  if (type) {
    vals.push(type);
    clauses.push(`provider_type = $${vals.length}`);
  }
  if (enabledOnly) clauses.push(`is_enabled = true`);
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const r = await pool.query(`SELECT * FROM ai_provider ${where} ORDER BY sort_order, created_at`, vals);
  return r.rows.map((row) => mapProvider(row as Record<string, unknown>));
}
