import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { DEMO_OWNER_USER_ID } from "@/lib/owner-session";
import {
  ensureDefaultStore,
  ensureMerchantForUser,
  incrementMerchantLogin,
} from "@/lib/merchant/ensure";

const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(req: NextRequest) {
  const admin = req.cookies.get("admin_demo_session")?.value === "1";
  if (admin) {
    return NextResponse.json({ user: { id: DEMO_OWNER_USER_ID } });
  }
  const uid = req.cookies.get("voiceila_user_id")?.value ?? "";
  if (UUID.test(uid)) {
    return NextResponse.json({ user: { id: uid } });
  }
  return NextResponse.json({ user: null });
}

export async function POST(req: NextRequest) {
  let body: {
    login_type?: string;
    nickname?: string;
    account?: string;
    password?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }

  const loginType = body.login_type ?? "wechat_scan";
  const nickname = String(body.nickname ?? "用户").slice(0, 200);

  if (loginType === "admin_password") {
    const account = String(body.account ?? "");
    const password = String(body.password ?? "");
    const expectUser = process.env.VOICEILA_ADMIN_USER ?? "admin";
    const expectPass = process.env.VOICEILA_ADMIN_PASSWORD ?? "admin";
    if (account !== expectUser || password !== expectPass) {
      return NextResponse.json({ message: "账号或密码错误" }, { status: 401 });
    }
    const ownerId = process.env.VOICEILA_OWNER_USER_ID?.trim() || DEMO_OWNER_USER_ID;
    const res = NextResponse.json({ user: { id: ownerId } });
    res.cookies.set("voiceila_user_id", ownerId, {
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
      httpOnly: true,
      sameSite: "lax",
    });
    return res;
  }

  if (loginType === "wechat_scan") {
    const id = randomUUID();
    try {
      const pool = getPool();
      await pool.query(
        `INSERT INTO wechat_users (user_id, nickname, login_type, last_login_at)
         VALUES ($1::uuid, $2, $3, now())
         ON CONFLICT (user_id) DO UPDATE SET
           nickname = EXCLUDED.nickname,
           login_type = EXCLUDED.login_type,
           last_login_at = EXCLUDED.last_login_at`,
        [id, nickname, loginType]
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("Missing database URL") || msg.includes("Missing database")) {
        return NextResponse.json({ message: "服务器未配置 DATABASE_URL，无法完成登录。" }, { status: 503 });
      }
      return NextResponse.json({ message: `登录落库失败：${msg}` }, { status: 500 });
    }
    const res = NextResponse.json({ user: { id } });
    res.cookies.set("voiceila_user_id", id, {
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
      httpOnly: true,
      sameSite: "lax",
    });
    try {
      const pool = getPool();
      await ensureMerchantForUser(pool, id);
      await ensureDefaultStore(pool, id);
      await incrementMerchantLogin(pool, id);
    } catch {
      /* migration may not be applied */
    }
    return res;
  }

  return NextResponse.json({ message: "Unsupported login_type" }, { status: 400 });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set("voiceila_user_id", "", { path: "/", maxAge: 0 });
  return res;
}
