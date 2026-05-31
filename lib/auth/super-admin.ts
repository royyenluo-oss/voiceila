import { normalizePhone } from "./phone-utils";
import { verifySmsCode } from "./sms-memory";

/** 超级管理员固定手机号（与商户登录独立，可同时拥有商户身份） */
export const SUPER_ADMIN_PHONES = ["13817086508", "13248369692"] as const;

export const SUPER_ADMIN_CODE = "888888";

const ADMIN_SMS_KEY_PREFIX = "admin:";

export function adminSmsKey(phone: string): string {
  return `${ADMIN_SMS_KEY_PREFIX}${normalizePhone(phone)}`;
}

export function isSuperAdminPhone(phone: string): boolean {
  const p = normalizePhone(phone);
  return (SUPER_ADMIN_PHONES as readonly string[]).includes(p);
}

/** 未配置短信服务时使用固定验证码 */
export function verifySuperAdminFixedLogin(phone: string, code: string): boolean {
  return isSuperAdminPhone(phone) && code.trim() === SUPER_ADMIN_CODE;
}

export function verifySuperAdminSmsLogin(phone: string, code: string): boolean {
  return isSuperAdminPhone(phone) && verifySmsCode(adminSmsKey(phone), code);
}

export type AdminLoginMode = "fixed" | "sms";

export function verifySuperAdminLogin(phone: string, code: string, mode: AdminLoginMode): boolean {
  if (!isSuperAdminPhone(phone)) return false;
  if (mode === "sms") {
    if (code.trim() === SUPER_ADMIN_CODE) return false;
    return verifySuperAdminSmsLogin(phone, code);
  }
  return verifySuperAdminFixedLogin(phone, code);
}

/** @deprecated 仅兼容旧调用；新逻辑请传入 mode */
export function verifySuperAdminLoginLegacy(phone: string, code: string): boolean {
  return verifySuperAdminFixedLogin(phone, code);
}
