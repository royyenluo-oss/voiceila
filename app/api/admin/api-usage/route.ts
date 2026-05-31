import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import * as XLSX from "xlsx";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req);
  if (!auth.ok) return auth.response;

  const sp = req.nextUrl.searchParams;
  const serviceType = sp.get("serviceType")?.trim() || "";
  const status = sp.get("status")?.trim() || "";
  const providerName = sp.get("providerName")?.trim() || "";
  const exportExcel = sp.get("export") === "1";
  const summaryOnly = sp.get("summary") === "1";
  const limit = Math.min(Number(sp.get("limit") || 200), 5000);
  const offset = Math.max(Number(sp.get("offset") || 0), 0);

  const pool = getPool();
  const conds: string[] = [`created_at >= now() - interval '30 days'`];
  const vals: unknown[] = [];
  let n = 1;

  if (serviceType) {
    conds.push(`service_type = $${n++}`);
    vals.push(serviceType);
  }
  if (status) {
    conds.push(`status = $${n++}`);
    vals.push(status);
  }
  if (providerName) {
    conds.push(`provider_name ILIKE $${n++}`);
    vals.push(`%${providerName}%`);
  }

  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

  if (summaryOnly) {
    const sum = await pool.query(
      `SELECT service_type, provider_name, status, count(*)::int AS cnt
       FROM platform_api_usage_logs ${where}
       GROUP BY service_type, provider_name, status
       ORDER BY cnt DESC`,
      vals
    );
    return withAdminActivity(jsonOk({ summary: sum.rows }));
  }

  const countR = await pool.query<{ c: string }>(
    `SELECT count(*)::text AS c FROM platform_api_usage_logs ${where}`,
    vals
  );
  const total = Number(countR.rows[0]?.c ?? 0);

  vals.push(limit, offset);
  const rows = await pool.query(
    `SELECT id, service_type, provider_name, provider_id, merchant_id, store_id,
            actor_phone, request_summary, status, error_message, created_at::text
     FROM platform_api_usage_logs ${where}
     ORDER BY created_at DESC
     LIMIT $${n++} OFFSET $${n}`,
    vals
  );

  if (exportExcel) {
    const sheet = rows.rows.map((r) => ({
      时间: r.created_at,
      服务: r.service_type,
      提供商: r.provider_name ?? "",
      状态: r.status,
      摘要: r.request_summary ?? "",
      操作人: r.actor_phone ?? "",
      错误: r.error_message ?? "",
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet), "调用记录");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="api-usage-${Date.now()}.xlsx"`,
      },
    });
  }

  return withAdminActivity(jsonOk({ total, records: rows.rows }));
}
