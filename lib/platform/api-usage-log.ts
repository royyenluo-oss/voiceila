import type { Pool } from "pg";

export type ApiServiceType = "sms" | "ocr" | "llm" | "asr" | "other";

export async function writeApiUsageLog(
  pool: Pool,
  entry: {
    serviceType: ApiServiceType;
    providerName?: string | null;
    providerId?: string | null;
    merchantId?: string | null;
    storeId?: string | null;
    actorPhone?: string | null;
    requestSummary?: string | null;
    status?: "ok" | "error";
    errorMessage?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO platform_api_usage_logs (
        service_type, provider_name, provider_id, merchant_id, store_id,
        actor_phone, request_summary, status, error_message, metadata
      ) VALUES ($1,$2,$3::uuid,$4::uuid,$5::uuid,$6,$7,$8,$9,$10::jsonb)`,
      [
        entry.serviceType,
        entry.providerName ?? null,
        entry.providerId ?? null,
        entry.merchantId ?? null,
        entry.storeId ?? null,
        entry.actorPhone ?? null,
        (entry.requestSummary ?? "").slice(0, 500),
        entry.status ?? "ok",
        entry.errorMessage?.slice(0, 500) ?? null,
        JSON.stringify(entry.metadata ?? {}),
      ]
    );
    await pool.query(
      `DELETE FROM platform_api_usage_logs WHERE created_at < now() - interval '30 days'`
    );
  } catch {
    /* ignore */
  }
}
