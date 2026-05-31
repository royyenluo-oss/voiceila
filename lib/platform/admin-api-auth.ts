import type { NextRequest } from "next/server";
import { jsonErr } from "@/lib/api/json-error";
import { getAdminContextFromRequest } from "@/lib/auth/is-admin";
import { touchAdminActivity } from "@/lib/auth/session-activity";
import { NextResponse } from "next/server";

export async function requireAdminApi(
  req: NextRequest,
  opts?: { superOnly?: boolean }
): Promise<
  | { ok: true; phone: string; role: "super" | "regular"; isSuper: boolean }
  | { ok: false; response: NextResponse }
> {
  const ctx = await getAdminContextFromRequest(req);
  if (!ctx) {
    return { ok: false, response: jsonErr("未登录或会话已过期（15 分钟无操作）", 401) };
  }
  if (opts?.superOnly && !ctx.isSuper) {
    return { ok: false, response: jsonErr("仅超级管理员可执行此操作", 403) };
  }
  return { ok: true, phone: ctx.phone, role: ctx.role, isSuper: ctx.isSuper };
}

export function withAdminActivity(res: NextResponse): NextResponse {
  touchAdminActivity(res);
  return res;
}
