import { NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";

const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(req: Request) {
  let body: {
    store_id?: string;
    name?: string;
    phone?: string;
    invite_code?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ message: "Invalid JSON" }, { status: 400 });
  }

  const storeId = String(body.store_id ?? "").trim();
  const name = String(body.name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const inviteCode = String(body.invite_code ?? "").trim();

  if (!UUID.test(storeId)) {
    return NextResponse.json({ message: "缺少或无效的门店参数" }, { status: 400 });
  }
  if (!name || !phone) {
    return NextResponse.json({ message: "请填写姓名与手机号" }, { status: 400 });
  }

  const memberNo = `M${Date.now().toString(36).toUpperCase()}`;
  let registrationSource: "self" | "invite" = "self";
  let inviterId: string | null = null;
  let inviteRowId: string | null = null;
  let usedCount = 0;

  try {
    const pool = getPool();

    if (inviteCode) {
      const cr = await pool.query<{
        id: string;
        inviter_member_id: string | null;
        max_uses: number | null;
        used_count: number;
      }>(
        `SELECT id, inviter_member_id, max_uses, used_count FROM store_invite_codes
         WHERE store_id = $1::uuid AND code = $2 LIMIT 1`,
        [storeId, inviteCode]
      );
      const row = cr.rows[0];
      if (!row) {
        return NextResponse.json({ message: "邀请码无效" }, { status: 400 });
      }
      if (row.max_uses != null && row.used_count >= row.max_uses) {
        return NextResponse.json({ message: "邀请码已用尽" }, { status: 400 });
      }
      registrationSource = "invite";
      inviterId = row.inviter_member_id;
      inviteRowId = row.id;
      usedCount = row.used_count;
    }

    await pool.query(
      `INSERT INTO members (store_id, member_no, name, phone, registration_source, inviter_member_id, invite_code)
       VALUES ($1::uuid, $2, $3, $4, $5, $6::uuid, $7)`,
      [storeId, memberNo, name, phone, registrationSource, inviterId, inviteCode || null]
    );

    if (inviteRowId) {
      await pool.query(`UPDATE store_invite_codes SET used_count = $1 WHERE id = $2::uuid`, [
        usedCount + 1,
        inviteRowId,
      ]);
    }

    return NextResponse.json({ ok: true, member_no: memberNo });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("Missing database URL") || msg.includes("Missing database")) {
      return NextResponse.json({ message: "服务器未配置数据库连接。" }, { status: 503 });
    }
    return NextResponse.json({ message: `注册失败：${msg}` }, { status: 500 });
  }
}
