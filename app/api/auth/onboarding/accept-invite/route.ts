import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";
import { applyStaffInviteRow } from "@/lib/auth/staff-invites";
import { getAccessibleStoreIds } from "@/lib/auth/store-access";
import { listPendingStaffInvites } from "@/lib/auth/onboarding";
import { attachStoreCookie } from "@/lib/store-session";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: { inviteId?: string; storeId?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }
  const inviteId = String(body.inviteId ?? "").trim();
  const storeId = String(body.storeId ?? "").trim();
  if (!inviteId) return jsonErr("缺少 inviteId");

  const pool = getPool();
  const phone = await getBoundPhoneForUser(pool, userId);
  if (!phone) return jsonErr("请先绑定手机号", 400);

  const pending = await listPendingStaffInvites(pool, phone);
  const invite = pending.find((i) => i.id === inviteId);
  if (!invite) return jsonErr("邀请不存在或已失效", 404);

  const row = await pool.query<{
    id: string;
    merchant_id: string;
    phone: string;
    role_name: string;
    permissions: string[];
    role_id: string | null;
  }>(`SELECT id, merchant_id, phone, role_name, permissions, role_id FROM merchant_staff_invites WHERE id = $1::uuid`, [
    inviteId,
  ]);
  const inv = row.rows[0];
  if (!inv) return jsonErr("邀请不存在", 404);

  await applyStaffInviteRow(pool, inv, userId);

  const storeIds = await getAccessibleStoreIds(pool, userId);
  let targetStoreId = storeId;
  if (targetStoreId && !storeIds.includes(targetStoreId)) {
    return jsonErr("无权进入该门店", 403);
  }
  if (!targetStoreId) {
    if (storeIds.length === 1) targetStoreId = storeIds[0];
    else if (invite.storePreview.length === 1) targetStoreId = invite.storePreview[0].id;
  }

  const res = jsonOk({
    ok: true,
    redirect: targetStoreId ? "/dashboard" : "/store-select",
    storeId: targetStoreId ?? null,
  });
  if (targetStoreId) attachStoreCookie(res, targetStoreId);
  return res;
}
