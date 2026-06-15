import fs from "node:fs";
import path from "node:path";
import type { Pool } from "pg";
import { readCertSerialNo } from "@/lib/wechat-pay/cert";

export type PlatformPaymentConfigRow = {
  wechat_enabled: boolean;
  wechat_mch_id: string;
  wechat_app_id: string;
  wechat_apiv3_key: string;
  wechat_cert_serial_no: string;
  wechat_key_path: string;
  wechat_cert_path: string;
  wechat_notify_url: string;
  alipay_enabled: boolean;
  alipay_app_id: string;
  alipay_private_key: string;
  alipay_public_key: string;
};

export type PlatformPaymentConfigPublic = PlatformPaymentConfigRow & {
  wechatConfigured: boolean;
  wechatActive: boolean;
  wechatKeyExists: boolean;
  wechatCertExists: boolean;
};

const DEFAULT: PlatformPaymentConfigRow = {
  wechat_enabled: false,
  wechat_mch_id: "",
  wechat_app_id: "",
  wechat_apiv3_key: "",
  wechat_cert_serial_no: "",
  wechat_key_path: "certs/wechat/platform/apiclient_key.pem",
  wechat_cert_path: "certs/wechat/platform/apiclient_cert.pem",
  wechat_notify_url: "",
  alipay_enabled: false,
  alipay_app_id: "",
  alipay_private_key: "",
  alipay_public_key: "",
};

function certExists(relPath: string): boolean {
  if (!relPath.trim()) return false;
  const p = path.isAbsolute(relPath) ? relPath : path.join(process.cwd(), relPath);
  return fs.existsSync(p);
}

export function isWechatPlatformConfigComplete(
  c: Pick<
    PlatformPaymentConfigRow,
    "wechat_mch_id" | "wechat_app_id" | "wechat_apiv3_key" | "wechat_key_path"
  >
): boolean {
  return Boolean(
    c.wechat_mch_id.trim() &&
      c.wechat_app_id.trim() &&
      c.wechat_apiv3_key.trim().length === 32 &&
      certExists(c.wechat_key_path)
  );
}

export function isWechatPlatformActive(c: PlatformPaymentConfigRow): boolean {
  return c.wechat_enabled && isWechatPlatformConfigComplete(c);
}

export async function getPlatformPaymentConfig(pool: Pool): Promise<PlatformPaymentConfigRow> {
  try {
    const r = await pool.query<PlatformPaymentConfigRow>(
      `SELECT wechat_enabled, wechat_mch_id, wechat_app_id, wechat_apiv3_key,
              wechat_cert_serial_no, wechat_key_path, wechat_cert_path, wechat_notify_url,
              alipay_enabled, alipay_app_id, alipay_private_key, alipay_public_key
       FROM platform_payment_config WHERE id = 1 LIMIT 1`
    );
    return r.rows[0] ?? DEFAULT;
  } catch {
    return DEFAULT;
  }
}

export function toPublicPlatformPaymentConfig(c: PlatformPaymentConfigRow): PlatformPaymentConfigPublic {
  const configured = isWechatPlatformConfigComplete(c);
  return {
    ...c,
    wechat_apiv3_key: c.wechat_apiv3_key ? "******" : "",
    alipay_private_key: c.alipay_private_key ? "******" : "",
    wechatConfigured: configured,
    wechatActive: isWechatPlatformActive(c),
    wechatKeyExists: certExists(c.wechat_key_path),
    wechatCertExists: certExists(c.wechat_cert_path),
  };
}

export async function upsertPlatformPaymentConfig(
  pool: Pool,
  patch: Partial<PlatformPaymentConfigRow> & { wechat_apiv3_key?: string; alipay_private_key?: string }
): Promise<PlatformPaymentConfigRow> {
  const cur = await getPlatformPaymentConfig(pool);
  const next: PlatformPaymentConfigRow = {
    wechat_enabled: patch.wechat_enabled ?? cur.wechat_enabled,
    wechat_mch_id: patch.wechat_mch_id?.trim() ?? cur.wechat_mch_id,
    wechat_app_id: patch.wechat_app_id?.trim() ?? cur.wechat_app_id,
    wechat_apiv3_key:
      patch.wechat_apiv3_key !== undefined && patch.wechat_apiv3_key !== "******"
        ? patch.wechat_apiv3_key.trim()
        : cur.wechat_apiv3_key,
    wechat_cert_serial_no: patch.wechat_cert_serial_no?.trim() ?? cur.wechat_cert_serial_no,
    wechat_key_path: patch.wechat_key_path?.trim() || cur.wechat_key_path,
    wechat_cert_path: patch.wechat_cert_path?.trim() || cur.wechat_cert_path,
    wechat_notify_url: patch.wechat_notify_url?.trim() ?? cur.wechat_notify_url,
    alipay_enabled: patch.alipay_enabled ?? cur.alipay_enabled,
    alipay_app_id: patch.alipay_app_id?.trim() ?? cur.alipay_app_id,
    alipay_private_key:
      patch.alipay_private_key !== undefined && patch.alipay_private_key !== "******"
        ? patch.alipay_private_key.trim()
        : cur.alipay_private_key,
    alipay_public_key: patch.alipay_public_key?.trim() ?? cur.alipay_public_key,
  };

  if (!next.wechat_cert_serial_no && certExists(next.wechat_cert_path)) {
    try {
      next.wechat_cert_serial_no = readCertSerialNo(next.wechat_cert_path);
    } catch {
      /* keep empty */
    }
  }

  await pool.query(
    `INSERT INTO platform_payment_config (
       id, wechat_enabled, wechat_mch_id, wechat_app_id, wechat_apiv3_key,
       wechat_cert_serial_no, wechat_key_path, wechat_cert_path, wechat_notify_url,
       alipay_enabled, alipay_app_id, alipay_private_key, alipay_public_key, updated_at
     ) VALUES (1, $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now())
     ON CONFLICT (id) DO UPDATE SET
       wechat_enabled = EXCLUDED.wechat_enabled,
       wechat_mch_id = EXCLUDED.wechat_mch_id,
       wechat_app_id = EXCLUDED.wechat_app_id,
       wechat_apiv3_key = EXCLUDED.wechat_apiv3_key,
       wechat_cert_serial_no = EXCLUDED.wechat_cert_serial_no,
       wechat_key_path = EXCLUDED.wechat_key_path,
       wechat_cert_path = EXCLUDED.wechat_cert_path,
       wechat_notify_url = EXCLUDED.wechat_notify_url,
       alipay_enabled = EXCLUDED.alipay_enabled,
       alipay_app_id = EXCLUDED.alipay_app_id,
       alipay_private_key = EXCLUDED.alipay_private_key,
       alipay_public_key = EXCLUDED.alipay_public_key,
       updated_at = now()`,
    [
      next.wechat_enabled,
      next.wechat_mch_id,
      next.wechat_app_id,
      next.wechat_apiv3_key,
      next.wechat_cert_serial_no,
      next.wechat_key_path,
      next.wechat_cert_path,
      next.wechat_notify_url,
      next.alipay_enabled,
      next.alipay_app_id,
      next.alipay_private_key,
      next.alipay_public_key,
    ]
  );
  return next;
}
