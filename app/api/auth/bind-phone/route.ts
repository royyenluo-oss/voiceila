import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr } from "@/lib/api/json-error";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { isValidSmsCode } from "@/lib/auth/sms-code";
import { verifySmsCode } from "@/lib/auth/sms-memory";
import { linkSessionUserToPhone } from "@/lib/auth/account-link";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";
import { ensureMerchantContextForLogin, getMerchantByOwner } from "@/lib/merchant/ensure";
import { sessionCookieOptions } from "@/lib/auth/cookie-options";
import { MERCHANT_COOKIE_MAX_AGE, touchMerchantActivity } from "@/lib/auth/session-activity";
import { writeAuditLog } from "@/lib/platform/audit-log";

export async function POST(req: NextRequest) {
  const userId = getSessionUserId(req);
  if (!userId) {
    return jsonErr("登录已过期，请返回登录页重新微信扫码", 401);
  }

  let body: { phone?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const phone = normalizePhone(String(body.phone ?? ""));
  const code = String(body.code ?? "").trim();
  if (!isValidCnMobile(phone)) return jsonErr("请输入正确的 11 位中国大陆手机号");
  if (!isValidSmsCode(code)) return jsonErr("请输入 6 位验证码");

  if (!verifySmsCode(phone, code)) {
    return jsonErr("验证码错误或已过期，请重新获取", 400);
  }

  const pool = getPool();

  try {
    const existing = await getBoundPhoneForUser(pool, userId);
    if (existing && existing !== phone) {
      return jsonErr("当前账号已绑定其他手机号，如需更换请联系管理员", 409);
    }

    const { canonicalUserId } = await linkSessionUserToPhone(pool, userId, phone);

    try {
      await ensureMerchantContextForLogin(pool, canonicalUserId, phone);
      const m = await getMerchantByOwner(pool, canonicalUserId);
      if (m && !m.contact_phone?.trim()) {
        await pool.query(
          `UPDATE merchants SET contact_phone = $2, updated_at = now() WHERE owner_user_id = $1::uuid`,
          [canonicalUserId, phone]
        );
      }
    } catch (merchantErr) {
      console.warn("[bind-phone] merchant sync:", merchantErr);
    }

    await writeAuditLog(pool, {
      category: "auth",
      action: "bind_phone",
      message: `微信用户绑定手机号 ${phone}`,
      actorPhone: phone,
      targetType: "user",
      targetId: canonicalUserId,
    });

    const res = NextResponse.json({ ok: true, phone, userId: canonicalUserId });
    res.cookies.set("voiceila_user_id", canonicalUserId, {
      ...sessionCookieOptions(req),
      maxAge: MERCHANT_COOKIE_MAX_AGE,
    });
    touchMerchantActivity(res, req);
    return res;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/已绑定其他微信/.test(msg)) return jsonErr(msg, 409);
    console.error("[bind-phone]", msg);
    if (/bound_phone|does not exist/i.test(msg)) {
      return jsonErr("数据库未迁移 bound_phone 字段，请联系管理员执行 user-bound-phone-migration.sql", 503);
    }
    await writeAuditLog(pool, {
      category: "error",
      action: "bind_phone_fail",
      level: "error",
      message: msg,
      actorPhone: phone,
      targetType: "user",
      targetId: userId,
    }).catch(() => undefined);
    return jsonErr(`绑定失败：${msg}`, 500);
  }
}
