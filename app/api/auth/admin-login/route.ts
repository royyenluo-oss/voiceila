import { NextRequest, NextResponse } from "next/server";
import { sessionCookieOptions } from "@/lib/auth/cookie-options";
import { guardSmsRelatedApi } from "@/lib/auth/sms-api-guard";
import { getPool } from "@/lib/db/pool";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import {
  verifySuperAdminLogin,
  isSuperAdminPhone,
  adminSmsKey,
  getSuperAdminFixedCode,
} from "@/lib/auth/super-admin";
import { checkSmsVerifyAllowed, verifySmsCode } from "@/lib/auth/sms-memory";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_PHONE_COOKIE,
  getVerifiedAdminPhone,
} from "@/lib/auth/admin-session";
import { createAdminSessionToken } from "@/lib/auth/admin-session-token";
import { getSystemConfig, isSmsServiceActive } from "@/lib/system-config";
import {
  activatePlatformAdminOnLogin,
  getPlatformAdminByPhone,
  isPlatformAdminPhone,
} from "@/lib/platform/admin-registry";
import { ADMIN_COOKIE_MAX_AGE, touchAdminActivity } from "@/lib/auth/session-activity";
import { writeAuditLog } from "@/lib/platform/audit-log";
import { touchStaffLastLogin } from "@/lib/platform/staff-registry";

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

  const pool = getPool();
  const isAdmin = await isPlatformAdminPhone(pool, phone);
  if (!isAdmin) {
    return NextResponse.json({ message: "非管理员账号" }, { status: 401 });
  }

  const adminRow = await getPlatformAdminByPhone(pool, phone);
  if (!adminRow?.is_active) {
    return NextResponse.json({ message: "管理员账号已停用" }, { status: 403 });
  }

  let mode: "fixed" | "sms" = "fixed";
  try {
    const cfg = await getSystemConfig(pool);
    mode = isSmsServiceActive(cfg) ? "sms" : "fixed";
  } catch {
    mode = "fixed";
  }

  const fixedCode = getSuperAdminFixedCode();
  let ok = false;
  if (adminRow.role === "super" && isSuperAdminPhone(phone)) {
    if (mode === "sms" && fixedCode && code === fixedCode) {
      return NextResponse.json({ message: "短信服务已启用，请使用短信验证码登录" }, { status: 401 });
    }
    ok = verifySuperAdminLogin(phone, code, mode);
  } else {
    if (fixedCode && code === fixedCode) {
      return NextResponse.json({ message: "普通管理员须使用短信验证码登录" }, { status: 401 });
    }
    const smsKey = adminSmsKey(phone);
    const gate = checkSmsVerifyAllowed(smsKey);
    if (!gate.ok) {
      return NextResponse.json({ message: gate.message }, { status: 429 });
    }
    ok = verifySmsCode(smsKey, code);
  }

  if (!ok) {
    const hint = mode === "sms" ? "验证码错误或已过期" : "验证码错误";
    return NextResponse.json({ message: hint }, { status: 401 });
  }

  await activatePlatformAdminOnLogin(pool, phone);
  await touchStaffLastLogin(pool, phone);
  await writeAuditLog(pool, {
    category: "admin",
    action: "admin_login",
    message: `${adminRow.role === "super" ? "超级" : "普通"}管理员登录`,
    actorPhone: phone,
    metadata: { role: adminRow.role },
  });

  const res = NextResponse.json({
    ok: true,
    phone,
    role: adminRow.role,
    message: "管理员登录成功",
    mode,
  });
  const cookieOpts = sessionCookieOptions(req);
  res.cookies.set(ADMIN_SESSION_COOKIE, await createAdminSessionToken(phone, ADMIN_COOKIE_MAX_AGE), {
    ...cookieOpts,
    maxAge: ADMIN_COOKIE_MAX_AGE,
  });
  res.cookies.set(ADMIN_PHONE_COOKIE, phone, {
    ...cookieOpts,
    maxAge: ADMIN_COOKIE_MAX_AGE,
  });
  touchAdminActivity(res, req);
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(ADMIN_PHONE_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set("voiceila_admin_activity", "", { path: "/", maxAge: 0 });
  return res;
}

export async function GET(req: NextRequest) {
  const phone = await getVerifiedAdminPhone(req);
  return NextResponse.json({ ok: !!phone, phone });
}
