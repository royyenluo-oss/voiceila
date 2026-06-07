import type { Pool } from "pg";
import type { AiGlobalConfigRow, AiProviderRow } from "./types";
import { getGlobalConfig, listProviders } from "./resolve-config";
import { invokeOcr, invokeLlm } from "./unified-client";
import type { PaddleOcrResult } from "@/lib/paddle-local-ocr";

export type FailoverInvokeResult<T> = {
  result: T;
  provider: AiProviderRow;
  switched: boolean;
  errors: { provider: AiProviderRow; message: string }[];
};

async function resolvePrimaryIds(
  pool: Pool,
  merchantId: string | null,
  global: AiGlobalConfigRow,
): Promise<{ ocrId: string | null; llmId: string | null }> {
  let ocrId = global.ocr_provider_id;
  let llmId = global.llm_provider_id;

  if (global.config_mode === "merchant" && merchantId) {
    const mc = await pool.query(
      `SELECT ocr_provider_id, llm_provider_id FROM merchant_ai_config WHERE merchant_id = $1::uuid`,
      [merchantId],
    );
    if (mc.rows[0]) {
      const row = mc.rows[0] as { ocr_provider_id?: string; llm_provider_id?: string };
      if (row.ocr_provider_id) ocrId = String(row.ocr_provider_id);
      if (row.llm_provider_id) llmId = String(row.llm_provider_id);
    }
  }

  return { ocrId, llmId };
}

function filterAllowed(providers: AiProviderRow[], allowedIds: string[]): AiProviderRow[] {
  if (!allowedIds.length) return providers;
  const allowed = new Set(allowedIds);
  return providers.filter((p) => allowed.has(p.id));
}

function orderWithPrimaryFirst(providers: AiProviderRow[], primaryId: string | null): AiProviderRow[] {
  if (!primaryId) return providers;
  const primary = providers.find((p) => p.id === primaryId);
  const rest = providers.filter((p) => p.id !== primaryId);
  return primary ? [primary, ...rest] : providers;
}

export async function buildProviderChain(
  pool: Pool,
  type: "ocr" | "llm",
  opts: {
    primaryId: string | null;
    allowedIds: string[];
    autoFailover: boolean;
  },
): Promise<AiProviderRow[]> {
  const all = await listProviders(pool, type, true);
  const allowed = filterAllowed(all, opts.allowedIds);
  const ordered = orderWithPrimaryFirst(allowed, opts.primaryId);
  if (!opts.autoFailover && opts.primaryId) {
    const primary = ordered.find((p) => p.id === opts.primaryId);
    return primary ? [primary] : ordered.slice(0, 1);
  }
  return ordered;
}

function formatFailoverError(
  type: "ocr" | "llm",
  errors: { provider: AiProviderRow; message: string }[],
): string {
  const label = type === "ocr" ? "OCR" : "LLM";
  if (!errors.length) return `所有 ${label} 引擎均不可用，请检查 AI 设置`;
  const detail = errors.map((e) => `${e.provider.name}: ${e.message}`).join("；");
  return `所有 ${label} 引擎均调用失败：${detail}`;
}

export async function invokeOcrWithFailover(
  pool: Pool,
  merchantId: string | null,
  file: File,
  timeoutMs: number,
): Promise<FailoverInvokeResult<PaddleOcrResult>> {
  const global = await getGlobalConfig(pool);
  if (!global) throw new Error("AI 全局配置未初始化");

  const { ocrId } = await resolvePrimaryIds(pool, merchantId, global);
  const allowedIds = global.config_mode === "merchant" ? global.merchant_allowed_ocr_ids : [];
  const chain = await buildProviderChain(pool, "ocr", {
    primaryId: ocrId,
    allowedIds,
    autoFailover: global.auto_failover_enabled,
  });

  if (!chain.length) throw new Error("未配置可用的 OCR 引擎");

  const errors: { provider: AiProviderRow; message: string }[] = [];
  for (const provider of chain) {
    try {
      const result = await invokeOcr(provider, file, timeoutMs);
      return {
        result,
        provider,
        switched: Boolean(ocrId && provider.id !== ocrId),
        errors,
      };
    } catch (e) {
      errors.push({
        provider,
        message: e instanceof Error ? e.message : "OCR 失败",
      });
    }
  }

  throw new Error(formatFailoverError("ocr", errors));
}

export async function invokeLlmWithFailover(
  pool: Pool,
  merchantId: string | null,
  buildParams: (provider: AiProviderRow) => { system: string; user: string },
  timeoutMs = 90_000,
): Promise<FailoverInvokeResult<string>> {
  const global = await getGlobalConfig(pool);
  if (!global) throw new Error("AI 全局配置未初始化");

  const { llmId } = await resolvePrimaryIds(pool, merchantId, global);
  const allowedIds = global.config_mode === "merchant" ? global.merchant_allowed_llm_ids : [];
  const chain = await buildProviderChain(pool, "llm", {
    primaryId: llmId,
    allowedIds,
    autoFailover: global.auto_failover_enabled,
  });

  if (!chain.length) throw new Error("未配置可用的结构化 LLM 引擎");

  const errors: { provider: AiProviderRow; message: string }[] = [];
  for (const provider of chain) {
    try {
      const params = buildParams(provider);
      const result = await invokeLlm(provider, { ...params, timeoutMs });
      return {
        result,
        provider,
        switched: Boolean(llmId && provider.id !== llmId),
        errors,
      };
    } catch (e) {
      errors.push({
        provider,
        message: e instanceof Error ? e.message : "LLM 失败",
      });
    }
  }

  throw new Error(formatFailoverError("llm", errors));
}
