import type { SystemConfigRow } from "@/lib/system-config";
import {
  formatTencentSmsError,
  looksLikeSmsSignIdNotName,
  normalizeTencentSmsSignName,
} from "@/lib/sms/tencent-sign";
import { resolveTencentSmsSignName } from "@/lib/sms/tencent-sign-resolve";

export type SendSmsResult = { ok: true } | { ok: false; message: string };

/** 腾讯云短信 SdkAppId（控制台「应用管理」），可通过环境变量配置 */
function getSmsSdkAppId(): string {
  return process.env.TENCENT_SMS_SDK_APP_ID?.trim() ?? "";
}

export async function sendTencentSms(
  config: Pick<SystemConfigRow, "sms_secret_id" | "sms_secret_key" | "sms_template_id" | "sms_sign_name">,
  phone: string,
  code: string
): Promise<SendSmsResult> {
  const sdkAppId = getSmsSdkAppId();
  if (!sdkAppId) {
    return { ok: false, message: "未配置 TENCENT_SMS_SDK_APP_ID 环境变量（腾讯云短信应用 ID）" };
  }

  const configuredSign = normalizeTencentSmsSignName(config.sms_sign_name);
  const templateId = config.sms_template_id.trim();
  if (!configuredSign) {
    return { ok: false, message: "短信签名未配置" };
  }
  if (looksLikeSmsSignIdNotName(configuredSign)) {
    return {
      ok: false,
      message:
        "短信签名不能填签名 ID（纯数字）。请在超管后台填写控制台「签名管理」里已审核通过的签名文字，例如公司全称。",
    };
  }
  if (!/^\d+$/.test(templateId)) {
    return { ok: false, message: "短信模板 ID 须为纯数字" };
  }

  try {
    const tencentcloud = await import("tencentcloud-sdk-nodejs");
    const SmsClient = tencentcloud.sms.v20210111.Client;

    const client = new SmsClient({
      credential: {
        secretId: config.sms_secret_id.trim(),
        secretKey: config.sms_secret_key.trim(),
      },
      region: process.env.TENCENT_SMS_REGION?.trim() || "ap-guangzhou",
      profile: {
        httpProfile: { reqMethod: "POST", reqTimeout: 30 },
      },
    });

    const signName = await resolveTencentSmsSignName(client, config);

    const resp = await client.SendSms({
      PhoneNumberSet: [`+86${phone}`],
      SmsSdkAppId: sdkAppId,
      SignName: signName,
      TemplateId: templateId,
      TemplateParamSet: [code],
    });

    const status = resp.SendStatusSet?.[0];
    if (status?.Code === "Ok") {
      return { ok: true };
    }
    const errMsg = status?.Message ?? resp.RequestId ?? "短信发送失败";
    return { ok: false, message: formatTencentSmsError(String(errMsg), signName) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, message: `腾讯云短信错误：${msg}` };
  }
}
