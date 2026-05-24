import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { verifySuperAdminLogin } from "@/lib/auth/super-admin";
import { ADMIN_SESSION_COOKIE } from "@/lib/auth/admin-session";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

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
  if (!verifySuperAdminLogin(phone, code)) {
    return NextResponse.json({ message: "非超级管理员账号或验证码错误" }, { status: 401 });
  }

  try {
    const pool = getPool();
    await pool.query(
      `INSERT INTO platform_admin_phones (phone) VALUES ($1) ON CONFLICT (phone) DO NOTHING`,
      [phone]
    );
  } catch {
    /* table may not exist */
  }

  const res = NextResponse.json({ ok: true, phone, message: "管理员登录成功" });
  res.cookies.set(ADMIN_SESSION_COOKIE, "1", {
    path: "/",
    maxAge: COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "lax",
  });
  res.cookies.set("voiceila_admin_phone", phone, {
    path: "/",
    maxAge: COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "lax",
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set("voiceila_admin_phone", "", { path: "/", maxAge: 0 });
  return res;
}

export async function GET(req: Request) {
  const cookie = (req as unknown as { cookies?: { get: (k: string) => { value?: string } } }).cookies;
  const ok = cookie?.get(ADMIN_SESSION_COOKIE)?.value === "1";
  const phone = cookie?.get("voiceila_admin_phone")?.value ?? null;
  return NextResponse.json({ ok: !!ok, phone });
}
