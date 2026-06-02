import { normalizePhone } from "./phone-utils";
import { verifySmsCode } from "./sms-memory";

const ADMIN_SMS_KEY_PREFIX = "admin:";

/** 开发环境默认超管手机号（生产须配置 VOICEILA_SUPER_ADMIN_PHONES） */
const DEV_DEFAULT_SUPER_ADMIN_PHONES = ["13817086508", "13248369692"] as const;

export function adminSmsKey(phone: string): string {
  return `${ADMIN_SMS_KEY_PREFIX}${normalizePhone(phone)}`;
}

export function getSuperAdminPhones(): readonly string[] {
  const raw = process.env.VOICEILA_SUPER_ADMIN_PHONES?.trim();
  if (raw) {
    return raw
      .split(",")
      .map((s) => normalizePhone(s.trim()))
      .filter(Boolean);
  }
  if (process.env.NODE_ENV === "production") return [];
  return DEV_DEFAULT_SUPER_ADMIN_PHONES;
}

export function getSuperAdminFixedCode(): string | null {
  const fromEnv = process.env.VOICEILA_SUPER_ADMIN_CODE?.trim();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === "production") return null;
  return "888888";
}

export function isSuperAdminPhone(phone: string): boolean {
  const p = normalizePhone(phone);
  return getSuperAdminPhones().includes(p);
}

export function verifySuperAdminFixedLogin(phone: string, code: string): boolean {
  const fixed = getSuperAdminFixedCode();
  if (!fixed) return false;
  return isSuperAdminPhone(phone) && code.trim() === fixed;
}

export function verifySuperAdminSmsLogin(phone: string, code: string): boolean {
  return isSuperAdminPhone(phone) && verifySmsCode(adminSmsKey(phone), code);
}

export type AdminLoginMode = "fixed" | "sms";

export function verifySuperAdminLogin(phone: string, code: string, mode: AdminLoginMode): boolean {
  if (!isSuperAdminPhone(phone)) return false;
  if (mode === "sms") {
    const fixed = getSuperAdminFixedCode();
    if (fixed && code.trim() === fixed) return false;
    return verifySuperAdminSmsLogin(phone, code);
  }
  return verifySuperAdminFixedLogin(phone, code);
}

/** @deprecated 仅兼容旧调用；新逻辑请传入 mode */
export function verifySuperAdminLoginLegacy(phone: string, code: string): boolean {
  return verifySuperAdminFixedLogin(phone, code);
}

/** @deprecated 使用 getSuperAdminPhones */
export const SUPER_ADMIN_PHONES = DEV_DEFAULT_SUPER_ADMIN_PHONES;
/** @deprecated 使用 getSuperAdminFixedCode */
export const SUPER_ADMIN_CODE = "888888";
