import fs from "node:fs";
import path from "node:path";
import { X509Certificate } from "node:crypto";

export function resolveCertPath(relPath: string): string {
  return path.isAbsolute(relPath) ? relPath : path.join(process.cwd(), relPath);
}

export function readCertSerialNo(certPath: string): string {
  const pem = fs.readFileSync(resolveCertPath(certPath), "utf8");
  const cert = new X509Certificate(pem);
  const hex = cert.serialNumber.replace(/:/g, "").toUpperCase();
  if (/^[0-9A-F]+$/.test(hex)) return hex;
  return BigInt(`0x${hex}`).toString(10);
}

export function readPrivateKey(keyPath: string): string {
  return fs.readFileSync(resolveCertPath(keyPath), "utf8");
}
