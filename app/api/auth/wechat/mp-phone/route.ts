import { NextRequest, NextResponse } from "next/server";
import { jsonErr } from "@/lib/api/json-error";
import { getSessionUserId } from "@/lib/auth/session-user";
import { getWechatMpConfig, getPhoneNumberByCode } from "@/lib/auth/wechat-miniprogram";
import { getPool } from "@/lib/db/pool";
import { setWechatUserBoundPhone } from "@/lib/auth/phone-binding";
import { ensureMerchantForUser, getMerchantByOwner } from "@/lib/merchant/ensure";

/**
 * 小程序 getPhoneNumber 授权后提交 phoneCode，绑定手机号并进入系统。
 * @see https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/getPhoneNumber.html
 */
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const cfg = getWechatMpConfig();
  if (!cfg) return jsonErr("未配置 WECHAT_MP_APP_ID / WECHAT_MP_APP_SECRET", 503);

  let body: { phoneCode?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }
  const phoneCode = String(body.phoneCode ?? "").trim();
  if (!phoneCode) return jsonErr("缺少 getPhoneNumber 返回的 code");

  try {
    const phone = await getPhoneNumberByCode(cfg, phoneCode);
    const pool = getPool();
    await setWechatUserBoundPhone(pool, userId, phone);
    try {
      await ensureMerchantForUser(pool, userId, phone);
      const m = await getMerchantByOwner(pool, userId);
      if (m && !m.contact_phone?.trim()) {
        await pool.query(`UPDATE merchants SET contact_phone = $2, updated_at = now() WHERE owner_user_id = $1::uuid`, [
          userId,
          phone,
        ]);
      }
    } catch {
      /* ignore */
    }
    return NextResponse.json({ ok: true, phone });
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "获取手机号失败", 502);
  }
}
