/** Mainland China mobile: 1 + 3-9 + 9 digits */
export const CN_MOBILE_RE = /^1[3-9]\d{9}$/;

export function isValidCnMobile(phone: string): boolean {
  return CN_MOBILE_RE.test(phone.trim());
}

export function normalizePhone(phone: string): string {
  return phone.trim().replace(/\s+/g, "");
}
