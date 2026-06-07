import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { isPlatformAdminFromRequest } from "@/lib/auth/is-admin";
import { jsonErr, jsonOk } from "@/lib/api/json-error";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(req: NextRequest, ctx: Ctx) {
  if (!(await isPlatformAdminFromRequest(req))) return jsonErr("仅超级管理员可操作", 403);
  const pool = getPool();

  const { id } = await ctx.params;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const r = await pool.query(
    `UPDATE merchants SET
      shop_name = COALESCE(NULLIF($2,''), shop_name),
      contact_name = COALESCE(NULLIF($3,''), contact_name),
      contact_phone = COALESCE(NULLIF($4,''), contact_phone),
      address = COALESCE(NULLIF($5,''), address),
      status = COALESCE(NULLIF($6,''), status),
      updated_at = now()
    WHERE id = $1::uuid
    RETURNING *`,
    [
      id,
      String(body.shop_name ?? "").trim(),
      String(body.contact_name ?? "").trim(),
      String(body.contact_phone ?? "").trim(),
      String(body.address ?? "").trim(),
      body.status === "disabled" ? "disabled" : body.status === "active" ? "active" : "",
    ]
  );
  if (!r.rows[0]) return jsonErr("商户不存在", 404);
  return jsonOk({ merchant: r.rows[0] });
}
