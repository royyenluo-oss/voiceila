import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { sessionCookieOptions } from "@/lib/auth/cookie-options";
import { isDevWechatScanLoginEnabled } from "@/lib/auth/dev-login";
import { getPool } from "@/lib/db/pool";
import {
  ensureDefaultStore,
  ensureMerchantForUser,
  incrementMerchantLogin,
} from "@/lib/merchant/ensure";
import {
  getMerchantActivityValid,
  MERCHANT_COOKIE_MAX_AGE,
  touchMerchantActivity,
} from "@/lib/auth/session-activity";

const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(req: NextRequest) {
  const uid = req.cookies.get("voiceila_user_id")?.value ?? "";
  if (UUID.test(uid) && getMerchantActivityValid(req)) {
    const res = NextResponse.json({ user: { id: uid } });
    touchMerchantActivity(res, req);
    return res;
  }
  return NextResponse.json({ user: null });
}

export async function POST(req: NextRequest) {
  let body: {
    login_type?: string;
    nickname?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }

  const loginType = body.login_type ?? "wechat_scan";
  const nickname = String(body.nickname ?? "用户").slice(0, 200);

  if (loginType === "wechat_scan") {
    if (!isDevWechatScanLoginEnabled()) {
      return NextResponse.json(
        { message: "该登录方式已禁用，请使用手机号或微信扫码登录" },
        { status: 403 }
      );
    }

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
      ...sessionCookieOptions(req),
      maxAge: MERCHANT_COOKIE_MAX_AGE,
    });
    touchMerchantActivity(res, req);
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
  res.cookies.set("voiceila_merchant_activity", "", { path: "/", maxAge: 0 });
  return res;
}
