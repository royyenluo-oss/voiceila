import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import * as XLSX from "xlsx";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req);
  if (!auth.ok) return auth.response;

  const sp = req.nextUrl.searchParams;
  const category = sp.get("category")?.trim() || "";
  const level = sp.get("level")?.trim() || "";
  const q = sp.get("q")?.trim() || "";
  const exportExcel = sp.get("export") === "1";
  const limit = Math.min(Number(sp.get("limit") || 200), 5000);
  const offset = Math.max(Number(sp.get("offset") || 0), 0);

  const pool = getPool();
  const conds: string[] = [`created_at >= now() - interval '30 days'`];
  const vals: unknown[] = [];
  let n = 1;

  if (category) {
    conds.push(`category = $${n++}`);
    vals.push(category);
  }
  if (level) {
    conds.push(`level = $${n++}`);
    vals.push(level);
  }
  if (q) {
    conds.push(`(message ILIKE $${n} OR actor_phone ILIKE $${n} OR action ILIKE $${n})`);
    vals.push(`%${q}%`);
    n++;
  }

  const where = conds.length ? `WHERE ${conds.join(" AND ")}` : "";

  const countR = await pool.query<{ c: string }>(
    `SELECT count(*)::text AS c FROM platform_audit_logs ${where}`,
    vals
  );
  const total = Number(countR.rows[0]?.c ?? 0);

  vals.push(limit, offset);
  const rows = await pool.query(
    `SELECT id, category, action, level, message, actor_phone, target_type, target_id, metadata, created_at::text
     FROM platform_audit_logs ${where}
     ORDER BY created_at DESC
     LIMIT $${n++} OFFSET $${n}`,
    vals
  );

  if (exportExcel) {
    const sheet = rows.rows.map((r) => ({
      时间: r.created_at,
      分类: r.category,
      动作: r.action,
      级别: r.level,
      说明: r.message,
      操作人: r.actor_phone ?? "",
      对象类型: r.target_type ?? "",
      对象ID: r.target_id ?? "",
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet), "运营日志");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    return new NextResponse(buf, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="audit-logs-${Date.now()}.xlsx"`,
      },
    });
  }

  return withAdminActivity(jsonOk({ total, logs: rows.rows }));
}
