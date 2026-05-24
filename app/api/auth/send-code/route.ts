import { NextResponse } from "next/server";
import { isMagicPhoneLoginEnabled, isMagicPhoneNumber } from "@/lib/auth/magic-login";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { canSendSms, smsDebugEnabled, storeSmsCode } from "@/lib/auth/sms-memory";

function randomSixDigit(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function POST(req: Request) {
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
  storeSmsCode(phone, code);

  const payload: { ok: boolean; expiresIn: number; debugCode?: string } = {
    ok: true,
    expiresIn: 300,
  };
  if (smsDebugEnabled()) {
    payload.debugCode = code;
  }

  return NextResponse.json(payload);
}
