/**
 * Phase 3 Task P3.9: 密钥包络加密
 * API Key、身份证号等高敏感数据使用 AES-256-GCM 加密存储。
 * 数据库只保存密文和密钥版本。
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const KEY_VERSION = process.env.VOICEILA_ENC_KEY_VERSION ?? "v1";
const ENC_KEY_HEX = process.env.VOICEILA_ENC_KEY ?? "";

function getKey(): Buffer {
  if (!ENC_KEY_HEX) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("生产环境必须设置 VOICEILA_ENC_KEY（32 字节 hex）");
    }
    // 开发/测试：使用固定 key
    return Buffer.alloc(32, 0x42);
  }
  const key = Buffer.from(ENC_KEY_HEX, "hex");
  if (key.length !== 32) throw new Error("VOICEILA_ENC_KEY 必须为 32 字节 hex 编码");
  return key;
}

export type EncryptedPayload = {
  v: string; // key version
  iv: string; // hex
  ct: string; // hex (ciphertext + auth tag)
};

/** 加密明文，返回可存入数据库的 JSON 结构 */
export function encryptString(plaintext: string): EncryptedPayload {
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    v: KEY_VERSION,
    iv: iv.toString("hex"),
    ct: Buffer.concat([ct, tag]).toString("hex"),
  };
}

/** 解密 */
export function decryptString(payload: EncryptedPayload): string {
  const key = getKey();
  const data = Buffer.from(payload.ct, "hex");
  const ct = data.subarray(0, data.length - 16);
  const tag = data.subarray(data.length - 16);
  const iv = Buffer.from(payload.iv, "hex");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}
