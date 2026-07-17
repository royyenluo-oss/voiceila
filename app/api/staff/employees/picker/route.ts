import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonOk } from "@/lib/api/json-error";
import { listStaffPicker } from "@/lib/platform/staff-registry";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req);
  if (!auth.ok) return auth.response;

  const excludeId = req.nextUrl.searchParams.get("exclude")?.trim() || undefined;
  const pool = getPool();
  const rows = await listStaffPicker(pool, excludeId);
  return withAdminActivity(
    jsonOk({
      employees: rows.map((r) => ({
        id: r.id,
        displayName: r.display_name,
        employeeNo: r.employee_no,
        phone: r.phone,
      })),
    })
  );
}
