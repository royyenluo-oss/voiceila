import crypto from "node:crypto";
import { readPrivateKey } from "@/lib/wechat-pay/cert";

export function randomNonce(len = 32): string {
  return crypto.randomBytes(len).toString("hex").slice(0, len);
}

export function signWechatPayV3(params: {
  method: string;
  urlPath: string;
  body: string;
  mchId: string;
  serialNo: string;
  keyPath: string;
}): { authorization: string; timestamp: string; nonce: string } {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = randomNonce(32);
  const message = `${params.method}\n${params.urlPath}\n${timestamp}\n${nonce}\n${params.body}\n`;
  const privateKey = readPrivateKey(params.keyPath);
  const signature = crypto.createSign("RSA-SHA256").update(message).sign(privateKey, "base64");
  const authorization =
    `WECHATPAY2-SHA256-RSA2048 mchid="${params.mchId}",` +
    `nonce_str="${nonce}",signature="${signature}",timestamp="${timestamp}",serial_no="${params.serialNo}"`;
  return { authorization, timestamp, nonce };
}

export function decryptNotifyResource(params: {
  apiV3Key: string;
  nonce: string;
  associatedData: string;
  ciphertext: string;
}): string {
  const key = Buffer.from(params.apiV3Key, "utf8");
  const ciphertext = Buffer.from(params.ciphertext, "base64");
  const authTag = ciphertext.subarray(ciphertext.length - 16);
  const data = ciphertext.subarray(0, ciphertext.length - 16);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(params.nonce, "utf8"));
  if (params.associatedData) {
    decipher.setAAD(Buffer.from(params.associatedData, "utf8"));
  }
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
