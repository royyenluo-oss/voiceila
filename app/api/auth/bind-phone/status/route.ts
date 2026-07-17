import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";
import { getWechatOpenidForUser } from "@/lib/auth/wechat-user";

function maskPhone(phone: string): string {
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const pool = getPool();
  const boundPhone = await getBoundPhoneForUser(pool, userId);
  const openid = await getWechatOpenidForUser(pool, userId);

  return jsonOk({
    bound: Boolean(boundPhone),
    phone: boundPhone ? maskPhone(boundPhone) : null,
    /** 微信扫码/小程序登录且未绑定手机时须先绑定 */
    requireBind: Boolean(openid) && !boundPhone,
  });
}
