import type { Pool } from "pg";

export type AuditCategory = "sms" | "auth" | "admin" | "merchant" | "error" | "system";

export async function writeAuditLog(
  pool: Pool,
  entry: {
    category: AuditCategory;
    action: string;
    message: string;
    level?: "info" | "warn" | "error";
    actorPhone?: string | null;
    targetType?: string | null;
    targetId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  try {
    await pool.query(
      `INSERT INTO platform_audit_logs (category, action, level, message, actor_phone, target_type, target_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [
        entry.category,
        entry.action,
        entry.level ?? "info",
        entry.message.slice(0, 2000),
        entry.actorPhone ?? null,
        entry.targetType ?? null,
        entry.targetId ?? null,
        JSON.stringify(entry.metadata ?? {}),
      ]
    );
    await pool.query(
      `DELETE FROM platform_audit_logs WHERE created_at < now() - interval '30 days'`
    );
  } catch {
    /* table may not exist before migration */
  }
}
