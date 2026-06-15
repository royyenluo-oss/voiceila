import fs from "node:fs";
import path from "node:path";
import type { Pool } from "pg";
import { readCertSerialNo } from "@/lib/wechat-pay/cert";
import {
  defaultStoreCertPaths,
  resolveExistingCertPath,
  storeCertFileExists,
} from "@/lib/wechat-pay/store-cert-storage";
import type { WechatPayRuntime } from "@/lib/wechat-pay/types";

export type StorePaymentConfigRow = {
  store_id: string;
  wechat_micropay_enabled: boolean;
  wechat_mch_id: string;
  wechat_app_id: string;
  wechat_apiv3_key: string;
  wechat_cert_serial_no: string;
  wechat_key_path: string;
  wechat_cert_path: string;
  wechat_notify_url: string;
  alipay_enabled: boolean;
  alipay_app_id: string;
};

export type StorePaymentConfigPublic = Omit<StorePaymentConfigRow, "wechat_apiv3_key"> & {
  wechat_apiv3_key: string;
  wechatConfigured: boolean;
  wechatMicropayActive: boolean;
  wechatKeyExists: boolean;
  wechatCertExists: boolean;
};

export type StorePaymentRuntime = WechatPayRuntime & { storeId: string };

function certExists(relPath: string): boolean {
  if (!relPath.trim()) return false;
  const p = path.isAbsolute(relPath) ? relPath : path.join(process.cwd(), relPath);
  return fs.existsSync(p);
}

function pathsForStore(storeId: string, row?: Pick<StorePaymentConfigRow, "wechat_key_path" | "wechat_cert_path">) {
  const defaults = defaultStoreCertPaths(storeId);
  return {
    keyPath: resolveExistingCertPath(storeId, "key", row?.wechat_key_path || defaults.keyPath),
    certPath: resolveExistingCertPath(storeId, "cert", row?.wechat_cert_path || defaults.certPath),
  };
}

/** 付款码：商户号 + APIv3 密钥 + 私钥；AppID 可选（小程序 JSAPI 才需要） */
export function isStoreWechatConfigComplete(
  c: Pick<StorePaymentConfigRow, "store_id" | "wechat_mch_id" | "wechat_apiv3_key" | "wechat_key_path">
): boolean {
  const storeId = c.store_id.trim();
  if (!storeId) return false;
  const keyPath = resolveExistingCertPath(storeId, "key", c.wechat_key_path);
  return Boolean(c.wechat_mch_id.trim() && c.wechat_apiv3_key.trim().length === 32 && certExists(keyPath));
}

export function isStoreWechatMicropayActive(c: StorePaymentConfigRow): boolean {
  return c.wechat_micropay_enabled && isStoreWechatConfigComplete(c);
}

export async function getStorePaymentConfig(
  pool: Pool,
  storeId: string
): Promise<StorePaymentConfigRow | null> {
  const r = await pool.query<StorePaymentConfigRow>(
    `SELECT store_id, wechat_micropay_enabled, wechat_mch_id, wechat_app_id, wechat_apiv3_key,
            wechat_cert_serial_no, wechat_key_path, wechat_cert_path, wechat_notify_url,
            alipay_enabled, alipay_app_id
     FROM store_payment_config WHERE store_id = $1::uuid LIMIT 1`,
    [storeId]
  );
  return r.rows[0] ?? null;
}

export function toPublicStorePaymentConfig(
  c: StorePaymentConfigRow | null,
  storeId: string
): StorePaymentConfigPublic {
  const defaults = defaultStoreCertPaths(storeId);
  const row: StorePaymentConfigRow = c ?? {
    store_id: storeId,
    wechat_micropay_enabled: false,
    wechat_mch_id: "",
    wechat_app_id: "",
    wechat_apiv3_key: "",
    wechat_cert_serial_no: "",
    wechat_key_path: defaults.keyPath,
    wechat_cert_path: defaults.certPath,
    wechat_notify_url: "",
    alipay_enabled: false,
    alipay_app_id: "",
  };
  const paths = pathsForStore(storeId, row);
  const configured = isStoreWechatConfigComplete({ ...row, wechat_key_path: paths.keyPath });
  return {
    ...row,
    wechat_key_path: paths.keyPath,
    wechat_cert_path: paths.certPath,
    wechat_apiv3_key: row.wechat_apiv3_key ? "******" : "",
    wechatConfigured: configured,
    wechatMicropayActive: row.wechat_micropay_enabled && configured,
    wechatKeyExists: storeCertFileExists(storeId, "key") || certExists(paths.keyPath),
    wechatCertExists: storeCertFileExists(storeId, "cert") || certExists(paths.certPath),
  };
}

export async function upsertStorePaymentConfig(
  pool: Pool,
  storeId: string,
  patch: Partial<Omit<StorePaymentConfigRow, "store_id">> & { wechat_apiv3_key?: string }
): Promise<StorePaymentConfigRow> {
  const defaults = defaultStoreCertPaths(storeId);
  const cur = (await getStorePaymentConfig(pool, storeId)) ?? {
    store_id: storeId,
    wechat_micropay_enabled: false,
    wechat_mch_id: "",
    wechat_app_id: "",
    wechat_apiv3_key: "",
    wechat_cert_serial_no: "",
    wechat_key_path: defaults.keyPath,
    wechat_cert_path: defaults.certPath,
    wechat_notify_url: "",
    alipay_enabled: false,
    alipay_app_id: "",
  };

  const next: StorePaymentConfigRow = {
    store_id: storeId,
    wechat_micropay_enabled: patch.wechat_micropay_enabled ?? cur.wechat_micropay_enabled,
    wechat_mch_id: patch.wechat_mch_id?.trim() ?? cur.wechat_mch_id,
    wechat_app_id: patch.wechat_app_id !== undefined ? patch.wechat_app_id.trim() : cur.wechat_app_id,
    wechat_apiv3_key:
      patch.wechat_apiv3_key !== undefined && patch.wechat_apiv3_key !== "******"
        ? patch.wechat_apiv3_key.trim()
        : cur.wechat_apiv3_key,
    wechat_cert_serial_no: patch.wechat_cert_serial_no?.trim() ?? cur.wechat_cert_serial_no,
    wechat_key_path: patch.wechat_key_path?.trim() || cur.wechat_key_path || defaults.keyPath,
    wechat_cert_path: patch.wechat_cert_path?.trim() || cur.wechat_cert_path || defaults.certPath,
    wechat_notify_url: patch.wechat_notify_url?.trim() ?? cur.wechat_notify_url,
    alipay_enabled: patch.alipay_enabled ?? cur.alipay_enabled,
    alipay_app_id: patch.alipay_app_id?.trim() ?? cur.alipay_app_id,
  };

  if (!next.wechat_cert_serial_no && certExists(next.wechat_cert_path)) {
    try {
      next.wechat_cert_serial_no = readCertSerialNo(next.wechat_cert_path);
    } catch {
      /* keep empty */
    }
  }

  await pool.query(
    `INSERT INTO store_payment_config (
       store_id, wechat_micropay_enabled, wechat_mch_id, wechat_app_id, wechat_apiv3_key,
       wechat_cert_serial_no, wechat_key_path, wechat_cert_path, wechat_notify_url,
       alipay_enabled, alipay_app_id, updated_at
     ) VALUES ($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now())
     ON CONFLICT (store_id) DO UPDATE SET
       wechat_micropay_enabled = EXCLUDED.wechat_micropay_enabled,
       wechat_mch_id = EXCLUDED.wechat_mch_id,
       wechat_app_id = EXCLUDED.wechat_app_id,
       wechat_apiv3_key = EXCLUDED.wechat_apiv3_key,
       wechat_cert_serial_no = EXCLUDED.wechat_cert_serial_no,
       wechat_key_path = EXCLUDED.wechat_key_path,
       wechat_cert_path = EXCLUDED.wechat_cert_path,
       wechat_notify_url = EXCLUDED.wechat_notify_url,
       alipay_enabled = EXCLUDED.alipay_enabled,
       alipay_app_id = EXCLUDED.alipay_app_id,
       updated_at = now()`,
    [
      storeId,
      next.wechat_micropay_enabled,
      next.wechat_mch_id,
      next.wechat_app_id,
      next.wechat_apiv3_key,
      next.wechat_cert_serial_no,
      next.wechat_key_path,
      next.wechat_cert_path,
      next.wechat_notify_url,
      next.alipay_enabled,
      next.alipay_app_id,
    ]
  );
  return next;
}

export async function resolveStoreWechatRuntime(
  pool: Pool,
  storeId: string
): Promise<StorePaymentRuntime | null> {
  const cfg = await getStorePaymentConfig(pool, storeId);
  if (!cfg || !isStoreWechatMicropayActive(cfg)) return null;

  const paths = pathsForStore(storeId, cfg);
  let serial = cfg.wechat_cert_serial_no.trim();
  if (!serial && certExists(paths.certPath)) {
    serial = readCertSerialNo(paths.certPath);
  }
  if (!serial) return null;

  return {
    storeId,
    mchId: cfg.wechat_mch_id.trim(),
    appId: cfg.wechat_app_id.trim(),
    apiV3Key: cfg.wechat_apiv3_key.trim(),
    certSerialNo: serial,
    keyPath: paths.keyPath,
    certPath: paths.certPath,
    notifyUrl: cfg.wechat_notify_url.trim(),
  };
}
