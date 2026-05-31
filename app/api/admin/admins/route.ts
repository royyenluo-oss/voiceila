import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import {
  createRegularPlatformAdmin,
  listPlatformAdmins,
} from "@/lib/platform/admin-registry";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import { writeAuditLog } from "@/lib/platform/audit-log";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;

  const pool = getPool();
  const list = await listPlatformAdmins(pool);
  return withAdminActivity(
    jsonOk({
      admins: list.map((a) => ({
        id: a.id,
        phone: a.phone,
        displayName: a.display_name,
        role: a.role,
        isActive: a.is_active,
        activatedAt: a.activated_at,
        createdAt: a.created_at,
        createdByPhone: a.created_by_phone,
      })),
    })
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;

  let body: { phone?: string; displayName?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const phone = normalizePhone(String(body.phone ?? ""));
  const displayName = String(body.displayName ?? "").trim();
  if (!isValidCnMobile(phone)) return jsonErr("请输入正确的 11 位手机号");
  if (!displayName) return jsonErr("请填写管理员姓名");

  const pool = getPool();
  try {
    const row = await createRegularPlatformAdmin(pool, {
      phone,
      displayName,
      createdByPhone: auth.phone,
    });
    await writeAuditLog(pool, {
      category: "admin",
      action: "create_admin",
      message: `添加普通管理员：${displayName}（${phone}）`,
      actorPhone: auth.phone,
      targetType: "admin",
      targetId: row.id,
    });
    return withAdminActivity(
      jsonOk({
        admin: {
          id: row.id,
          phone: row.phone,
          displayName: row.display_name,
          role: row.role,
          activatedAt: row.activated_at,
        },
        message: "已添加。该手机号首次短信验证码登录后即生效。",
      })
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return jsonErr(msg, 400);
  }
}
