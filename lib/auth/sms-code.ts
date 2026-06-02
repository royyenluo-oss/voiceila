import { randomInt } from "crypto";

/** 6 位数字短信验证码（密码学安全随机） */
export function randomSmsCode(): string {
  return String(randomInt(100000, 1_000_000));
}
