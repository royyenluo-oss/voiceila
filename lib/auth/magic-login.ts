import { normalizePhone } from "./phone-utils";

/** Magic phone login for dev/QA; disable in prod with NEXT_PUBLIC_ENABLE_MAGIC_LOGIN=0 */
export function isMagicPhoneLoginEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_MAGIC_LOGIN !== "0";
}

export function getMagicPhoneCredentials(): { phone: string; code: string } {
  return {
    phone: normalizePhone(process.env.VOICEILA_MAGIC_PHONE ?? "13817086508"),
    code: (process.env.VOICEILA_MAGIC_CODE ?? "888888").trim(),
  };
}

export function isMagicPhoneNumber(phone: string): boolean {
  if (!isMagicPhoneLoginEnabled()) return false;
  return normalizePhone(phone) === getMagicPhoneCredentials().phone;
}

export function isMagicPhoneMatch(phone: string, code: string): boolean {
  if (!isMagicPhoneLoginEnabled()) return false;
  const { phone: mPhone, code: mCode } = getMagicPhoneCredentials();
  return normalizePhone(phone) === mPhone && code.trim() === mCode;
}
