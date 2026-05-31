import type { SystemConfigRow } from "@/lib/system-config";
import { normalizeTencentSmsSignName } from "@/lib/sms/tencent-sign";

type SmsClientLike = {
  DescribeSmsSignList: (params: {
    International: number;
    Limit: number;
    Offset: number;
  }) => Promise<{
    DescribeSignListStatusSet?: Array<{
      SignName?: string;
      SignId?: number;
      StatusCode?: number;
    }>;
  }>;
};

/** StatusCode 0 = 已审核通过（国内短信） */
export async function fetchApprovedSmsSignNames(client: SmsClientLike): Promise<string[]> {
  const resp = await client.DescribeSmsSignList({ International: 0, Limit: 100, Offset: 0 });
  const list = resp.DescribeSignListStatusSet ?? [];
  return list
    .filter((x) => x.StatusCode === 0 && x.SignName?.trim())
    .map((x) => normalizeTencentSmsSignName(x.SignName!));
}

/** 将后台配置与控制台已审核签名对齐，避免填错 ID 或括号导致 SignatureIncorrectOrUnapproved */
export async function resolveTencentSmsSignName(
  client: SmsClientLike,
  config: Pick<SystemConfigRow, "sms_sign_name">
): Promise<string> {
  const configured = normalizeTencentSmsSignName(config.sms_sign_name);
  if (!configured) return configured;

  let approved: string[] = [];
  try {
    approved = await fetchApprovedSmsSignNames(client);
  } catch {
    return configured;
  }
  if (!approved.length) return configured;

  if (approved.includes(configured)) return configured;

  const lower = configured.toLowerCase();
  const fuzzy = approved.find(
    (s) => s.includes(configured) || configured.includes(s) || s.toLowerCase() === lower
  );
  if (fuzzy) return fuzzy;

  return approved[0]!;
}
