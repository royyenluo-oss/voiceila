import { NextResponse } from "next/server";
import { guardSmsRelatedApi } from "@/lib/auth/sms-api-guard";
import { isMagicPhoneNumber } from "@/lib/auth/magic-login";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { canSendSms, smsDebugEnabled, storeSmsCode } from "@/lib/auth/sms-memory";
import { getPool } from "@/lib/db/pool";
import { getSystemConfig, isSmsServiceActive } from "@/lib/system-config";
import { sendTencentSms } from "@/lib/sms/tencent-sms";
import { writeAuditLog } from "@/lib/platform/audit-log";
import { writeApiUsageLog } from "@/lib/platform/api-usage-log";

function randomSixDigit(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function POST(req: Request) {
  const blocked = guardSmsRelatedApi(req);
  if (blocked) return blocked;

  let body: { phone?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }
  const phone = normalizePhone(String(body.phone ?? ""));
  if (!isValidCnMobile(phone)) {
    return NextResponse.json({ message: "请输入正确的 11 位中国大陆手机号" }, { status: 400 });
  }

  if (isMagicPhoneNumber(phone)) {
    return NextResponse.json({
      ok: true,
      message: "该号码为开发测试号，请直接使用配置的验证码登录，无需获取短信。",
    });
  }

  const gate = canSendSms(phone);
  if (!gate.ok) {
    return NextResponse.json(
      { message: `请稍后再试，约 ${gate.waitSec ?? 60} 秒后可重新获取` },
      { status: 429 }
    );
  }

  const code = randomSixDigit();
  let sentViaTencent = false;

  try {
    const pool = getPool();
    const sysCfg = await getSystemConfig(pool);
    if (isSmsServiceActive(sysCfg)) {
      const sent = await sendTencentSms(sysCfg, phone, code);
      if (!sent.ok) {
        await writeAuditLog(pool, {
          category: "sms",
          action: "merchant_send_fail",
          level: "error",
          message: sent.message,
          actorPhone: phone,
        });
        await writeApiUsageLog(pool, {
          serviceType: "sms",
          providerName: "tencent",
          actorPhone: phone,
          requestSummary: `商户验证码 → ${phone}`,
          status: "error",
          errorMessage: sent.message,
        });
        return NextResponse.json({ message: sent.message }, { status: 502 });
      }
      sentViaTencent = true;
      await writeAuditLog(pool, {
        category: "sms",
        action: "merchant_send",
        message: "商户验证码已发送",
        actorPhone: phone,
      });
      await writeApiUsageLog(pool, {
        serviceType: "sms",
        providerName: "tencent",
        actorPhone: phone,
        requestSummary: `商户验证码 → ${phone}`,
        status: "ok",
      });
    }
  } catch {
    /* fall back to memory-only dev mode */
  }

  storeSmsCode(phone, code);

  const payload: { ok: boolean; expiresIn: number; debugCode?: string; channel?: string } = {
    ok: true,
    expiresIn: 360,
    channel: sentViaTencent ? "tencent" : "memory",
  };
  if (smsDebugEnabled() && !sentViaTencent) {
    payload.debugCode = code;
  }

  return NextResponse.json(payload);
}
