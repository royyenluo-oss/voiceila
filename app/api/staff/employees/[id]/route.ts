import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import {
  buildStaffInviteUrl,
  getStaffById,
  getStaffByPhone,
  getStaffSubordinates,
  getStaffSuperior,
  staffStatusLabel,
  updateStaffProfile,
} from "@/lib/platform/staff-registry";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import { resolveStaffPhotoUrl } from "@/lib/staff/photo-storage";
import type { StaffMenuKey } from "@/lib/staff/menu-permissions";

type Ctx = { params: Promise<{ id: string }> };

function publicOrigin(req: NextRequest): string {
  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host")?.trim() ||
    "www.zhihongxuan.com";
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "https";
  return `${proto}://${host}`;
}

async function toEmployeeDto(row: NonNullable<Awaited<ReturnType<typeof getStaffById>>>, origin: string, pool: ReturnType<typeof getPool>) {
  const superior = await getStaffSuperior(pool, row.id);
  const subordinates = await getStaffSubordinates(pool, row.id);
  return {
    id: row.id,
    phone: row.phone,
    displayName: row.display_name,
    employeeNo: row.employee_no,
    role: row.role,
    systemRole: row.role,
    status: staffStatusLabel(row),
    gender: row.gender,
    birthday: row.birthday,
    homeAddress: row.home_address,
    idNumber: row.id_number,
    email: row.email,
    photoUrl: resolveStaffPhotoUrl(row.photo_url),
    inviteCode: row.invite_code,
    inviteUrl: row.invite_code ? buildStaffInviteUrl(origin, row.invite_code) : "",
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    isActive: row.is_active,
    jobTitle: row.job_title,
    superiorId: superior?.id ?? null,
    superiorName: superior?.display_name ?? null,
    subordinateIds: subordinates.map((s) => s.id),
    subordinates: subordinates.map((s) => ({
      id: s.id,
      displayName: s.display_name,
      employeeNo: s.employee_no,
    })),
    menuPermissions: row.menu_permissions as StaffMenuKey[],
  };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = await requireAdminApi(req);
  if (!auth.ok) return auth.response;

  const { id } = await ctx.params;
  const pool = getPool();
  const row = await getStaffById(pool, id);
  if (!row) return jsonErr("员工不存在", 404);

  const me = await getStaffByPhone(pool, auth.phone);
  const isSelf = me?.id === row.id;
  if (!auth.isSuper && !isSelf) return jsonErr("无权查看该员工", 403);

  const origin = publicOrigin(req);
  return withAdminActivity(
    jsonOk({
      employee: await toEmployeeDto(row, origin, pool),
      canEdit: auth.isSuper || isSelf,
      canEditEmployeeNo: auth.isSuper,
      canEditAdminFields: auth.isSuper,
      isSelf,
    })
  );
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const auth = await requireAdminApi(req);
  if (!auth.ok) return auth.response;

  const { id } = await ctx.params;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const pool = getPool();
  const row = await getStaffById(pool, id);
  if (!row) return jsonErr("员工不存在", 404);

  const me = await getStaffByPhone(pool, auth.phone);
  const isSelf = me?.id === row.id;
  if (!auth.isSuper && !isSelf) return jsonErr("无权修改该员工", 403);

  try {
    const adminPatch =
      auth.isSuper
        ? {
            role: body.systemRole === "super" ? ("super" as const) : body.systemRole === "regular" ? ("regular" as const) : undefined,
            job_title: body.jobTitle != null ? String(body.jobTitle).trim() : undefined,
            superior_id:
              body.superiorId !== undefined ? (String(body.superiorId).trim() || null) : undefined,
            menu_permissions: Array.isArray(body.menuPermissions)
              ? (body.menuPermissions as StaffMenuKey[])
              : undefined,
          }
        : {};

    const subordinateIds = auth.isSuper && Array.isArray(body.subordinateIds)
      ? body.subordinateIds.map((v) => String(v))
      : undefined;

    const updated = await updateStaffProfile(
      pool,
      id,
      {
        display_name: body.displayName != null ? String(body.displayName).trim() : undefined,
        employee_no: auth.isSuper && body.employeeNo != null ? String(body.employeeNo).trim() : undefined,
        gender: body.gender != null ? String(body.gender).trim() : undefined,
        birthday: body.birthday != null ? String(body.birthday).trim() : undefined,
        home_address: body.homeAddress != null ? String(body.homeAddress).trim() : undefined,
        id_number: body.idNumber != null ? String(body.idNumber).trim() : undefined,
        email: body.email != null ? String(body.email).trim() : undefined,
        is_active: auth.isSuper && typeof body.isActive === "boolean" ? body.isActive : undefined,
        ...adminPatch,
      },
      subordinateIds ? { subordinateIds } : undefined
    );
    if (!updated) return jsonErr("员工不存在", 404);

    const origin = publicOrigin(req);
    return withAdminActivity(
      jsonOk({
        employee: await toEmployeeDto(updated, origin, pool),
        message: "已保存",
      })
    );
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "保存失败", 400);
  }
}
