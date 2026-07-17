import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getStaffByPhone, listCrmMerchants } from "@/lib/platform/staff-registry";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req);
  if (!auth.ok) return auth.response;

  try {
    const pool = getPool();
    const me = await getStaffByPhone(pool, auth.phone);
    const rows = await listCrmMerchants(pool, {
      isSuper: auth.isSuper,
      staffId: me?.id ?? null,
    });

    return withAdminActivity(
      jsonOk({
        items: rows.map((r) => ({
          id: r.id,
          province: r.province,
          city: r.city,
          district: r.district,
          address: r.address,
          shopName: r.shop_name,
          contactName: r.contact_name,
          contactPhone: r.contact_phone,
          status: r.status,
          statusLabel: r.status === "active" ? "使用中" : "注册中",
          isChain: r.is_chain,
          storeCount: r.store_count,
          staffName: r.staff_name,
          staffEmployeeNo: r.staff_employee_no,
          createdAt: r.created_at,
        })),
        scope: auth.isSuper ? "all" : "mine",
      })
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[staff/crm]", msg);
    return jsonErr(`CRM 加载失败：${msg}`, 500);
  }
}
