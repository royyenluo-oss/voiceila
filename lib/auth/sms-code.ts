import { randomInt } from "crypto";

export const SMS_CODE_LENGTH = 6;

/** 6 位数字短信验证码（密码学安全随机） */
export function randomSmsCode(): string {
  return String(randomInt(100000, 1_000_000));
}

/** 输入框归一化：仅数字，最多 6 位 */
export function normalizeSmsCodeInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, SMS_CODE_LENGTH);
}

export function isValidSmsCode(code: string): boolean {
  return new RegExp(`^\\d{${SMS_CODE_LENGTH}}$`).test(code);
}
