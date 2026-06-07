import type { Pool } from "pg";
import type { AiProviderRow } from "./types";
import { writeApiUsageLog } from "@/lib/platform/api-usage-log";

export async function logOcrApiUsage(
  pool: Pool,
  entry: {
    provider: Pick<AiProviderRow, "id" | "name">;
    merchantId?: string | null;
    storeId?: string | null;
    status: "ok" | "error";
    errorMessage?: string | null;
    requestSummary?: string | null;
  },
): Promise<void> {
  await writeApiUsageLog(pool, {
    serviceType: "ocr",
    providerName: entry.provider.name,
    providerId: entry.provider.id,
    merchantId: entry.merchantId ?? null,
    storeId: entry.storeId ?? null,
    requestSummary: entry.requestSummary ?? null,
    status: entry.status,
    errorMessage: entry.errorMessage ?? null,
  });
}

export type OcrUsageStat = {
  provider_id: string | null;
  provider_name: string | null;
  total: number;
  ok: number;
  error: number;
};

export async function queryOcrUsageStats(pool: Pool, merchantId?: string | null): Promise<OcrUsageStat[]> {
  const vals: unknown[] = [];
  let merchantFilter = "";
  if (merchantId) {
    merchantFilter = `AND merchant_id = $1::uuid`;
    vals.push(merchantId);
  }
  const r = await pool.query<OcrUsageStat>(
    `SELECT
       provider_id,
       provider_name,
       count(*)::int AS total,
       count(*) FILTER (WHERE status = 'ok')::int AS ok,
       count(*) FILTER (WHERE status = 'error')::int AS error
     FROM platform_api_usage_logs
     WHERE service_type = 'ocr'
       AND created_at >= now() - interval '30 days'
       ${merchantFilter}
     GROUP BY provider_id, provider_name
     ORDER BY total DESC`,
    vals,
  );
  return r.rows;
}
