import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import {
  createStaffEmployee,
  listStaffProfiles,
  staffStatusLabel,
} from "@/lib/platform/staff-registry";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import { writeAuditLog } from "@/lib/platform/audit-log";
import type { StaffMenuKey } from "@/lib/staff/menu-permissions";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;

  const pool = getPool();
  const list = await listStaffProfiles(pool);
  return withAdminActivity(
    jsonOk({
      employees: list.map((a) => ({
        id: a.id,
        phone: a.phone,
        displayName: a.display_name,
        employeeNo: a.employee_no,
        role: a.role,
        isActive: a.is_active,
        status: staffStatusLabel(a),
        activatedAt: a.activated_at,
        createdAt: a.created_at,
        lastLoginAt: a.last_login_at,
        jobTitle: a.job_title,
        inviteCode: a.invite_code,
      })),
    })
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;

  let body: {
    phone?: string;
    displayName?: string;
    employeeNo?: string;
    gender?: string;
    birthday?: string;
    homeAddress?: string;
    idNumber?: string;
    email?: string;
    systemRole?: string;
    jobTitle?: string;
    superiorId?: string;
    subordinateIds?: string[];
    menuPermissions?: StaffMenuKey[];
  };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const phone = normalizePhone(String(body.phone ?? ""));
  const displayName = String(body.displayName ?? "").trim();
  if (!isValidCnMobile(phone)) return jsonErr("请输入正确的 11 位手机号");
  if (!displayName) return jsonErr("请填写员工姓名");

  const pool = getPool();
  try {
    const row = await createStaffEmployee(pool, {
      phone,
      displayName,
      createdByPhone: auth.phone,
      role: body.systemRole === "super" ? "super" : "regular",
      employeeNo: body.employeeNo?.trim() || undefined,
      gender: body.gender,
      birthday: body.birthday,
      homeAddress: body.homeAddress,
      idNumber: body.idNumber,
      email: body.email,
      jobTitle: body.jobTitle,
      superiorId: body.superiorId?.trim() || null,
      subordinateIds: body.subordinateIds,
      menuPermissions: body.menuPermissions,
    });
    await writeAuditLog(pool, {
      category: "admin",
      action: "create_staff",
      message: `添加员工：${displayName}（${phone}）`,
      actorPhone: auth.phone,
      targetType: "staff",
      targetId: row.id,
    });
    return withAdminActivity(
      jsonOk({
        employee: {
          id: row.id,
          phone: row.phone,
          displayName: row.display_name,
          employeeNo: row.employee_no,
          inviteCode: row.invite_code,
        },
        message: "已添加员工，首次短信验证码登录后生效。",
      })
    );
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : String(e), 400);
  }
}
