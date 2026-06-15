import fs from "node:fs";
import path from "node:path";

const STORE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STORES_ROOT = path.join(process.cwd(), "certs", "wechat", "stores");

export type StoreCertKind = "key" | "cert";

export function assertValidStoreId(storeId: string): void {
  if (!STORE_ID_RE.test(storeId.trim())) {
    throw new Error("无效门店 ID");
  }
}

export function storeCertRelPath(storeId: string, kind: StoreCertKind): string {
  assertValidStoreId(storeId);
  const name = kind === "key" ? "apiclient_key.pem" : "apiclient_cert.pem";
  return `certs/wechat/stores/${storeId}/${name}`;
}

export function storeCertAbsPath(storeId: string, kind: StoreCertKind): string {
  return path.join(process.cwd(), storeCertRelPath(storeId, kind));
}

export function ensureStoreCertDir(storeId: string): string {
  assertValidStoreId(storeId);
  const dir = path.join(STORES_ROOT, storeId);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function validatePemContent(text: string, kind: StoreCertKind): void {
  const t = text.trim();
  if (t.length < 32 || t.length > 32_768) {
    throw new Error("证书文件大小异常");
  }
  if (kind === "key") {
    if (!/BEGIN (RSA )?PRIVATE KEY/.test(t)) {
      throw new Error("私钥格式无效，请上传 apiclient_key.pem");
    }
  } else if (!/BEGIN CERTIFICATE/.test(t)) {
    throw new Error("证书格式无效，请上传 apiclient_cert.pem");
  }
}

export function storeCertFileExists(storeId: string, kind: StoreCertKind): boolean {
  try {
    assertValidStoreId(storeId);
    return fs.existsSync(storeCertAbsPath(storeId, kind));
  } catch {
    return false;
  }
}

export function saveStoreCertFile(storeId: string, kind: StoreCertKind, fileBytes: Buffer): {
  relPath: string;
  absPath: string;
} {
  const text = fileBytes.toString("utf8");
  validatePemContent(text, kind);
  ensureStoreCertDir(storeId);
  const relPath = storeCertRelPath(storeId, kind);
  const absPath = path.join(process.cwd(), relPath);
  fs.writeFileSync(absPath, text, { mode: kind === "key" ? 0o600 : 0o644 });
  return { relPath, absPath };
}

export function defaultStoreCertPaths(storeId: string): { keyPath: string; certPath: string } {
  return {
    keyPath: storeCertRelPath(storeId, "key"),
    certPath: storeCertRelPath(storeId, "cert"),
  };
}

export function resolveExistingCertPath(storeId: string, kind: StoreCertKind, storedPath?: string): string {
  const defaults = defaultStoreCertPaths(storeId);
  const candidate = storedPath?.trim() || (kind === "key" ? defaults.keyPath : defaults.certPath);
  const abs = path.isAbsolute(candidate) ? candidate : path.join(process.cwd(), candidate);
  if (fs.existsSync(abs)) return candidate;
  const fallback = kind === "key" ? defaults.keyPath : defaults.certPath;
  if (fs.existsSync(storeCertAbsPath(storeId, kind))) return fallback;
  return candidate;
}
