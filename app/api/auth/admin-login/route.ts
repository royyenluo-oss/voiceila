import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { verifySuperAdminLogin, isSuperAdminPhone } from "@/lib/auth/super-admin";
import { adminSmsKey } from "@/lib/auth/super-admin";
import { verifySmsCode } from "@/lib/auth/sms-memory";
import { ADMIN_SESSION_COOKIE, ADMIN_PHONE_COOKIE } from "@/lib/auth/admin-session";
import { getSystemConfig, isSmsServiceActive } from "@/lib/system-config";
import {
  activatePlatformAdminOnLogin,
  getPlatformAdminByPhone,
  isPlatformAdminPhone,
} from "@/lib/platform/admin-registry";
import { ADMIN_COOKIE_MAX_AGE, touchAdminActivity } from "@/lib/auth/session-activity";
import { writeAuditLog } from "@/lib/platform/audit-log";

export async function POST(req: Request) {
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

  let ok = false;
  if (adminRow.role === "super" && isSuperAdminPhone(phone)) {
    if (mode === "sms" && code === "888888") {
      return NextResponse.json({ message: "短信服务已启用，请使用短信验证码登录" }, { status: 401 });
    }
    ok = verifySuperAdminLogin(phone, code, mode);
  } else {
    if (code === "888888") {
      return NextResponse.json({ message: "普通管理员须使用短信验证码登录" }, { status: 401 });
    }
    ok = verifySmsCode(adminSmsKey(phone), code);
  }

  if (!ok) {
    const hint = mode === "sms" ? "验证码错误或已过期" : "验证码错误";
    return NextResponse.json({ message: hint }, { status: 401 });
  }

  await activatePlatformAdminOnLogin(pool, phone);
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
  res.cookies.set(ADMIN_SESSION_COOKIE, "1", {
    path: "/",
    maxAge: ADMIN_COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "lax",
  });
  res.cookies.set(ADMIN_PHONE_COOKIE, phone, {
    path: "/",
    maxAge: ADMIN_COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "lax",
  });
  touchAdminActivity(res);
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(ADMIN_PHONE_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set("voiceila_admin_activity", "", { path: "/", maxAge: 0 });
  return res;
}

export async function GET(req: Request) {
  const cookie = (req as unknown as { cookies?: { get: (k: string) => { value?: string } } }).cookies;
  const ok = cookie?.get(ADMIN_SESSION_COOKIE)?.value === "1";
  const phone = cookie?.get(ADMIN_PHONE_COOKIE)?.value ?? null;
  return NextResponse.json({ ok: !!ok, phone });
}
