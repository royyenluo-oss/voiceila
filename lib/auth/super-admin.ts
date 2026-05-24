import { normalizePhone } from "./phone-utils";

/** 超级管理员固定手机号（与商户登录独立，可同时拥有商户身份） */
export const SUPER_ADMIN_PHONES = ["13817086508", "13248369692"] as const;

export const SUPER_ADMIN_CODE = "888888";

export function isSuperAdminPhone(phone: string): boolean {
  const p = normalizePhone(phone);
  return (SUPER_ADMIN_PHONES as readonly string[]).includes(p);
}

export function verifySuperAdminLogin(phone: string, code: string): boolean {
  return isSuperAdminPhone(phone) && code.trim() === SUPER_ADMIN_CODE;
}
