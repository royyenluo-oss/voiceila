import { NextRequest, NextResponse } from "next/server";
import { jsonErr } from "@/lib/api/json-error";
import { getSessionUserId } from "@/lib/auth/session-user";
import { resolvePublicUrl } from "@/lib/auth/public-origin";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { attachStoreCookie } from "@/lib/store-session";

/** 选店后服务端写入 current_store_id 并跳转（小程序 web-view 可靠） */
export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const storeId = req.nextUrl.searchParams.get("storeId")?.trim();
  if (!storeId) return jsonErr("缺少 storeId", 400);

  try {
    const pool = getPool();
    await assertUserOwnsStore(pool, userId, storeId);
    const res = NextResponse.redirect(resolvePublicUrl(req, "/dashboard"));
    attachStoreCookie(res, storeId);
    return res;
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "无权选择该门店", 403);
  }
}
