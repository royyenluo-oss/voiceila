import type { Pool } from "pg";
import { normalizeTencentSmsSignName } from "@/lib/sms/tencent-sign";

export type SystemConfigRow = {
  sms_secret_id: string;
  sms_secret_key: string;
  sms_template_id: string;
  sms_sign_name: string;
  is_sms_enabled: boolean;
};

export type SystemConfigPublic = SystemConfigRow & {
  smsConfigured: boolean;
  smsActive: boolean;
};

const DEFAULT: SystemConfigRow = {
  sms_secret_id: "",
  sms_secret_key: "",
  sms_template_id: "",
  sms_sign_name: "",
  is_sms_enabled: false,
};

export function isSmsConfigComplete(c: Pick<SystemConfigRow, "sms_secret_id" | "sms_secret_key" | "sms_template_id" | "sms_sign_name">): boolean {
  return Boolean(
    c.sms_secret_id.trim() &&
      c.sms_secret_key.trim() &&
      c.sms_template_id.trim() &&
      c.sms_sign_name.trim()
  );
}

/** 短信服务已完整配置且开关开启 → 强制走腾讯云短信 */
export function isSmsServiceActive(c: SystemConfigRow): boolean {
  return c.is_sms_enabled && isSmsConfigComplete(c);
}

export async function getSystemConfig(pool: Pool): Promise<SystemConfigRow> {
  try {
    const r = await pool.query<SystemConfigRow>(
      `SELECT sms_secret_id, sms_secret_key, sms_template_id, sms_sign_name, is_sms_enabled
       FROM system_config WHERE id = 1 LIMIT 1`
    );
    return r.rows[0] ?? DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function toPublicConfig(c: SystemConfigRow): SystemConfigPublic {
  const complete = isSmsConfigComplete(c);
  return {
    ...c,
    sms_secret_key: c.sms_secret_key ? "******" : "",
    smsConfigured: complete,
    smsActive: isSmsServiceActive(c),
  };
}

export async function upsertSystemConfig(
  pool: Pool,
  patch: Partial<SystemConfigRow> & { sms_secret_key?: string }
): Promise<SystemConfigRow> {
  const cur = await getSystemConfig(pool);
  const next: SystemConfigRow = {
    sms_secret_id: patch.sms_secret_id?.trim() ?? cur.sms_secret_id,
    sms_secret_key:
      patch.sms_secret_key !== undefined && patch.sms_secret_key !== "******"
        ? patch.sms_secret_key.trim()
        : cur.sms_secret_key,
    sms_template_id: patch.sms_template_id?.trim() ?? cur.sms_template_id,
    sms_sign_name:
      patch.sms_sign_name !== undefined
        ? normalizeTencentSmsSignName(patch.sms_sign_name)
        : cur.sms_sign_name,
    is_sms_enabled: patch.is_sms_enabled ?? cur.is_sms_enabled,
  };

  await pool.query(
    `INSERT INTO system_config (id, sms_secret_id, sms_secret_key, sms_template_id, sms_sign_name, is_sms_enabled, updated_at)
     VALUES (1, $1, $2, $3, $4, $5, now())
     ON CONFLICT (id) DO UPDATE SET
       sms_secret_id = EXCLUDED.sms_secret_id,
       sms_secret_key = EXCLUDED.sms_secret_key,
       sms_template_id = EXCLUDED.sms_template_id,
       sms_sign_name = EXCLUDED.sms_sign_name,
       is_sms_enabled = EXCLUDED.is_sms_enabled,
       updated_at = now()`,
    [next.sms_secret_id, next.sms_secret_key, next.sms_template_id, next.sms_sign_name, next.is_sms_enabled]
  );
  return next;
}
