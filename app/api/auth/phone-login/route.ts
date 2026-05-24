import { NextResponse } from "next/server";
import { isMagicPhoneMatch } from "@/lib/auth/magic-login";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { verifySmsCode } from "@/lib/auth/sms-memory";
import { verifySuperAdminLogin } from "@/lib/auth/super-admin";
import { getPool } from "@/lib/db/pool";
import {
  ensureDefaultStore,
  ensureMerchantForUser,
  getMerchantByOwner,
  incrementMerchantLogin,
} from "@/lib/merchant/ensure";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

async function upsertPhoneUser(pool: ReturnType<typeof getPool>, phone: string): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `INSERT INTO phone_accounts (phone, last_login_at)
     VALUES ($1, now())
     ON CONFLICT (phone) DO UPDATE SET last_login_at = now()
     RETURNING id`,
    [phone]
  );
  const userId = r.rows[0]?.id;
  if (!userId) throw new Error("无法创建账号");
  return userId;
}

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
  if (!/^\d{4,8}$/.test(code)) {
    return NextResponse.json({ message: "请输入验证码" }, { status: 400 });
  }

  // 超级管理员手机号请走 /admin/login，此处一律按商户身份登录
  if (verifySuperAdminLogin(phone, code)) {
    /* 允许 888888 作为商户登录验证码（与管理员后台独立会话） */
  } else if (isMagicPhoneMatch(phone, code)) {
    /* 开发魔法号 */
  } else if (!verifySmsCode(phone, code)) {
    return NextResponse.json({ message: "验证码错误，请重新输入" }, { status: 400 });
  }

  let userId: string;
  try {
    const pool = getPool();
    userId = await upsertPhoneUser(pool, phone);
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
    return NextResponse.json({ message: `登录失败：${msg}` }, { status: 500 });
  }

  try {
    const pool = getPool();
    const merchant = await getMerchantByOwner(pool, userId);
    if (merchant?.status === "disabled") {
      return NextResponse.json({ message: "商户账号已停用，请联系管理员" }, { status: 403 });
    }
    await ensureMerchantForUser(pool, userId, phone);
    await ensureDefaultStore(pool, userId);
    await incrementMerchantLogin(pool, userId);
  } catch {
    /* ignore if tables missing */
  }

  const res = NextResponse.json({
    user: { id: userId, phone },
    token: "cookie-session",
    message: "ok",
  });
  res.cookies.set("voiceila_user_id", userId, {
    path: "/",
    maxAge: COOKIE_MAX_AGE,
    httpOnly: true,
    sameSite: "lax",
  });
  return res;
}
