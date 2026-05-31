/** 腾讯云 SendSms 的 SignName：须与控制台「已审核签名」文本一致，不能填签名 ID */
export function normalizeTencentSmsSignName(raw: string): string {
  let s = raw.trim();
  s = s.replace(/^【\s*/, "").replace(/\s*】$/, "");
  s = s.replace(/^\[\s*/, "").replace(/\s*\]$/, "");
  return s.trim();
}

/** 纯数字多为误填 SignId（如 700692），非合法签名文案 */
export function looksLikeSmsSignIdNotName(signName: string): boolean {
  const s = signName.trim();
  return /^\d{4,12}$/.test(s);
}

export function formatTencentSmsError(message: string, signName: string): string {
  if (/SignatureIncorrectOrUnapproved|signature format is incorrect/i.test(message)) {
    const hint = looksLikeSmsSignIdNotName(signName)
      ? "当前「短信签名」疑似填成了签名 ID（纯数字），请改为控制台已审核通过的签名文字（如公司全称）。"
      : "请确认「短信签名」与腾讯云控制台已审核签名完全一致（不含【】括号），且与该 SdkAppId 应用关联。";
    return `${message}。${hint}`;
  }
  return message;
}
