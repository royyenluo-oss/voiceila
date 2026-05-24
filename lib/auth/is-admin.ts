import type { NextRequest } from "next/server";
import { isAdminPortalLoggedIn } from "./admin-session";

/** 超级管理员后台会话（与商户 voiceila_user_id 完全隔离） */
export function isPlatformAdminFromRequest(req: NextRequest): boolean {
  return isAdminPortalLoggedIn(req);
}

