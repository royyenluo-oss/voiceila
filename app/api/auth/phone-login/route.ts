import { NextRequest, NextResponse } from "next/server";
import { setMerchantSessionCookie } from "@/lib/auth/merchant-session-cookie";
import { guardSmsRelatedApi } from "@/lib/auth/sms-api-guard";
import { isMagicPhoneMatch } from "@/lib/auth/magic-login";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { isValidSmsCode } from "@/lib/auth/sms-code";
import { checkSmsVerifyAllowed, verifySmsCode } from "@/lib/auth/sms-memory";
import { getPool } from "@/lib/db/pool";
import { ensurePhoneAccountUserId, syncWechatUsersForPhoneLogin } from "@/lib/auth/account-link";
import {
  ensureMerchantContextForLogin,
  incrementMerchantLogin,
  getMerchantForUser,
} from "@/lib/merchant/ensure";
import { writeAuditLog } from "@/lib/platform/audit-log";
import { STAFF_REF_COOKIE, bindStaffReferralLead } from "@/lib/auth/staff-referral";

export async function POST(req: NextRequest) {
  const blocked = guardSmsRelatedApi(req);
  if (blocked) return blocked;

  let body: { phone?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }

  const phone = normalizePhone(String(body.phone ?? ""));
  const code = String(body.code ?? "").trim();

  if (!isValidCnMobile(phone)) {
    return NextResponse.json({ message: "请输入正确的 11 位中国大陆手机号" }, { status: 400 });
  }
  if (!isValidSmsCode(code)) {
    return NextResponse.json({ message: "请输入 6 位验证码" }, { status: 400 });
  }

  const magicOk = isMagicPhoneMatch(phone, code);
  if (!magicOk) {
    const gate = checkSmsVerifyAllowed(phone);
    if (!gate.ok) {
      return NextResponse.json({ message: gate.message }, { status: 429 });
    }
    if (!verifySmsCode(phone, code)) {
      return NextResponse.json({ message: "验证码错误，请重新输入" }, { status: 400 });
    }
  }

  let userId: string;
  const pool = getPool();
  try {
    userId = await ensurePhoneAccountUserId(pool, phone);
    await syncWechatUsersForPhoneLogin(pool, phone, userId);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("Missing database URL") || msg.includes("Missing database")) {
      return NextResponse.json({ message: "服务器未配置 DATABASE_URL" }, { status: 503 });
    }
    if (msg.toLowerCase().includes("phone_accounts") || msg.includes("does not exist")) {
      return NextResponse.json(
        { message: "数据库缺少 phone_accounts 表，请执行 postgres/phone-login-migration.sql" },
        { status: 503 }
      );
    }
    await writeAuditLog(pool, {
      category: "auth",
      action: "merchant_login_fail",
      level: "error",
      message: msg,
      actorPhone: phone,
    });
    return NextResponse.json({ message: `登录失败：${msg}` }, { status: 500 });
  }

  try {
    const refCode = req.cookies.get(STAFF_REF_COOKIE)?.value;
    if (refCode) {
      await bindStaffReferralLead(pool, phone, refCode);
    }
  } catch {
    /* ignore referral bind errors */
  }

  try {
    await ensureMerchantContextForLogin(pool, userId, phone);
    const merchant = await getMerchantForUser(pool, userId);
    if (merchant?.status === "disabled") {
      return NextResponse.json({ message: "商户账号已停用，请联系管理员" }, { status: 403 });
    }
    if (merchant?.owner_user_id === userId) {
      await incrementMerchantLogin(pool, userId);
    }
  } catch {
    /* ignore if tables missing */
  }

  await writeAuditLog(pool, {
    category: "auth",
    action: "merchant_login",
    message: `商户手机号登录成功`,
    actorPhone: phone,
    targetType: "user",
    targetId: userId,
  });

  const res = NextResponse.json({
    user: { id: userId, phone },
    token: "cookie-session",
    message: "ok",
  });
  try {
    await setMerchantSessionCookie(res, userId, req);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "会话写入失败";
    return NextResponse.json({ message: msg }, { status: 503 });
  }
  return res;
}
