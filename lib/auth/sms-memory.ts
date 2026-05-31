type Entry = { code: string; exp: number };

const g = globalThis as unknown as { __voiceilaSms?: Map<string, Entry> };

function map(): Map<string, Entry> {
  if (!g.__voiceilaSms) g.__voiceilaSms = new Map();
  return g.__voiceilaSms;
}

export function smsDebugEnabled(): boolean {
  return process.env.VOICEILA_SMS_DEBUG === "1" || process.env.NODE_ENV !== "production";
}

export const SMS_CODE_TTL_MS = 360_000; // 6 分钟有效

export function storeSmsCode(phone: string, code: string, ttlMs = SMS_CODE_TTL_MS) {
  map().set(phone, { code, exp: Date.now() + ttlMs });
}

export function verifySmsCode(phone: string, code: string): boolean {
  const row = map().get(phone);
  if (!row || Date.now() > row.exp) {
    map().delete(phone);
    return false;
  }
  if (row.code !== code.trim()) return false;
  map().delete(phone);
  return true;
}

const lastSend = new Map<string, number>();
const SEND_INTERVAL_MS = 50_000;

export function canSendSms(phone: string): { ok: boolean; waitSec?: number } {
  const t = lastSend.get(phone) ?? 0;
  const elapsed = Date.now() - t;
  if (elapsed < SEND_INTERVAL_MS) {
    return { ok: false, waitSec: Math.ceil((SEND_INTERVAL_MS - elapsed) / 1000) };
  }
  lastSend.set(phone, Date.now());
  return { ok: true };
}
