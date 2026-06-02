import { NextResponse } from "next/server";
import { guardSmsRelatedApi } from "@/lib/auth/sms-api-guard";
import { adminSmsKey } from "@/lib/auth/super-admin";
import { isPlatformAdminPhone } from "@/lib/platform/admin-registry";
import { writeAuditLog } from "@/lib/platform/audit-log";
import { writeApiUsageLog } from "@/lib/platform/api-usage-log";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { canSendSms, smsDebugEnabled, storeSmsCode } from "@/lib/auth/sms-memory";
import { getPool } from "@/lib/db/pool";
import { getSystemConfig, isSmsServiceActive } from "@/lib/system-config";
import { sendTencentSms } from "@/lib/sms/tencent-sms";
import { randomSmsCode } from "@/lib/auth/sms-code";
import { getSuperAdminFixedCode } from "@/lib/auth/super-admin";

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

  const pool = getPool();
  if (!(await isPlatformAdminPhone(pool, phone))) {
    return NextResponse.json({ message: "非管理员授权手机号" }, { status: 403 });
  }
  const sysCfg = await getSystemConfig(pool);
  if (!isSmsServiceActive(sysCfg)) {
    const fixed = getSuperAdminFixedCode();
    return NextResponse.json(
      {
        message: fixed
          ? "短信服务未启用，请使用环境变量配置的超级管理员固定验证码登录"
          : "短信服务未启用，请配置 VOICEILA_SUPER_ADMIN_CODE 或启用短信服务",
      },
      { status: 400 }
    );
  }

  const gate = canSendSms(adminSmsKey(phone));
  if (!gate.ok) {
    return NextResponse.json(
      { message: `请稍后再试，约 ${gate.waitSec ?? 60} 秒后可重新获取` },
      { status: 429 }
    );
  }

  const code = randomSmsCode();
  const sent = await sendTencentSms(sysCfg, phone, code);
  if (!sent.ok) {
    await writeAuditLog(pool, {
      category: "sms",
      action: "admin_send_fail",
      level: "error",
      message: sent.message,
      actorPhone: phone,
    });
    await writeApiUsageLog(pool, {
      serviceType: "sms",
      providerName: "tencent",
      actorPhone: phone,
      requestSummary: `admin验证码 → ${phone}`,
      status: "error",
      errorMessage: sent.message,
    });
    return NextResponse.json({ message: sent.message }, { status: 502 });
  }

  storeSmsCode(adminSmsKey(phone), code);
  await writeAuditLog(pool, {
    category: "sms",
    action: "admin_send",
    message: `管理员验证码已发送`,
    actorPhone: phone,
  });
  await writeApiUsageLog(pool, {
    serviceType: "sms",
    providerName: "tencent",
    actorPhone: phone,
    requestSummary: `admin验证码 → ${phone}`,
    status: "ok",
  });

  const payload: { ok: boolean; expiresIn: number; debugCode?: string } = {
    ok: true,
    expiresIn: 360,
  };
  if (smsDebugEnabled()) {
    payload.debugCode = code;
  }

  return NextResponse.json(payload);
}
