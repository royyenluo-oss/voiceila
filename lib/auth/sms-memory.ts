type Entry = { code: string; exp: number };

const g = globalThis as unknown as {
  __voiceilaSms?: Map<string, Entry>;
  __voiceilaSmsVerify?: Map<string, { fails: number; lockedUntil: number }>;
};

const MAX_VERIFY_FAILS = 10;
const VERIFY_LOCK_MS = 15 * 60 * 1000;

function map(): Map<string, Entry> {
  if (!g.__voiceilaSms) g.__voiceilaSms = new Map();
  return g.__voiceilaSms;
}

function verifyMap(): Map<string, { fails: number; lockedUntil: number }> {
  if (!g.__voiceilaSmsVerify) g.__voiceilaSmsVerify = new Map();
  return g.__voiceilaSmsVerify;
}

/** 仅显式 VOICEILA_SMS_DEBUG=1 时向客户端返回 debugCode */
export function smsDebugEnabled(): boolean {
  return process.env.VOICEILA_SMS_DEBUG === "1";
}

export const SMS_CODE_TTL_MS = 360_000; // 6 分钟有效

export function storeSmsCode(phone: string, code: string, ttlMs = SMS_CODE_TTL_MS) {
  pruneSmsMaps();
  map().set(phone, { code, exp: Date.now() + ttlMs });
  verifyMap().delete(phone);
}

export function checkSmsVerifyAllowed(key: string): { ok: true } | { ok: false; message: string } {
  const row = verifyMap().get(key);
  if (!row) return { ok: true };
  if (Date.now() < row.lockedUntil) {
    const waitMin = Math.ceil((row.lockedUntil - Date.now()) / 60_000);
    return { ok: false, message: `验证码尝试过多，请 ${waitMin} 分钟后再试` };
  }
  verifyMap().delete(key);
  return { ok: true };
}

function recordSmsVerifyFailure(key: string) {
  const m = verifyMap();
  const row = m.get(key) ?? { fails: 0, lockedUntil: 0 };
  row.fails += 1;
  if (row.fails >= MAX_VERIFY_FAILS) {
    row.lockedUntil = Date.now() + VERIFY_LOCK_MS;
    row.fails = 0;
  }
  m.set(key, row);
}

export function verifySmsCode(phone: string, code: string): boolean {
  pruneSmsMaps();
  const gate = checkSmsVerifyAllowed(phone);
  if (!gate.ok) return false;

  const row = map().get(phone);
  if (!row || Date.now() > row.exp) {
    map().delete(phone);
    recordSmsVerifyFailure(phone);
    return false;
  }
  if (row.code !== code.trim()) {
    recordSmsVerifyFailure(phone);
    return false;
  }
  map().delete(phone);
  verifyMap().delete(phone);
  return true;
}

const lastSend = new Map<string, number>();
const SEND_INTERVAL_MS = 50_000;

let lastPruneAt = 0;
const PRUNE_INTERVAL_MS = 10 * 60 * 1000;

function pruneSmsMaps() {
  const now = Date.now();
  if (now - lastPruneAt < PRUNE_INTERVAL_MS) return;
  lastPruneAt = now;
  for (const [k, v] of map()) {
    if (now > v.exp) map().delete(k);
  }
  for (const [k, v] of verifyMap()) {
    if (v.lockedUntil > 0 && now >= v.lockedUntil) verifyMap().delete(k);
  }
  for (const [k, t] of lastSend) {
    if (now - t > SEND_INTERVAL_MS * 3) lastSend.delete(k);
  }
}

export function canSendSms(phone: string): { ok: boolean; waitSec?: number } {
  pruneSmsMaps();
  const t = lastSend.get(phone) ?? 0;
  const elapsed = Date.now() - t;
  if (elapsed < SEND_INTERVAL_MS) {
    return { ok: false, waitSec: Math.ceil((SEND_INTERVAL_MS - elapsed) / 1000) };
  }
  lastSend.set(phone, Date.now());
  return { ok: true };
}
