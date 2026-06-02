import { NextResponse } from "next/server";
import { consumeRateLimit, getClientIp } from "@/lib/auth/rate-limit";
import { getPool } from "@/lib/db/pool";

const UUID = /^[0-9a-f-]{36}$/i;
const RATE_MAX = 20;
const RATE_WINDOW_MS = 60 * 60 * 1000;

export async function POST(req: Request) {
  const ip = getClientIp(req);
  const limited = consumeRateLimit(`member-register:${ip}`, RATE_MAX, RATE_WINDOW_MS);
  if (!limited.ok) {
    return NextResponse.json(
      { message: `注册过于频繁，请 ${limited.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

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
  const name = String(body.name ?? "").trim().slice(0, 100);
  const phone = String(body.phone ?? "").trim().slice(0, 20);
  const inviteCode = String(body.invite_code ?? "").trim().slice(0, 64);

  if (!UUID.test(storeId)) {
    return NextResponse.json({ message: "缺少或无效的门店参数" }, { status: 400 });
  }
  if (!name || !phone) {
    return NextResponse.json({ message: "请填写姓名与手机号" }, { status: 400 });
  }

  const memberNo = `M${Date.now().toString(36).toUpperCase()}`;

  try {
    const pool = getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const storeCheck = await client.query(`SELECT 1 FROM stores WHERE id = $1::uuid LIMIT 1`, [storeId]);
      if (!storeCheck.rows[0]) {
        await client.query("ROLLBACK");
        return NextResponse.json({ message: "门店不存在" }, { status: 400 });
      }

      let registrationSource: "self" | "invite" = "self";
      let inviterId: string | null = null;

      if (inviteCode) {
        const inc = await client.query<{ inviter_member_id: string | null }>(
          `UPDATE store_invite_codes
           SET used_count = used_count + 1
           WHERE store_id = $1::uuid AND code = $2
             AND (max_uses IS NULL OR used_count < max_uses)
           RETURNING inviter_member_id`,
          [storeId, inviteCode]
        );
        if (!inc.rows[0]) {
          await client.query("ROLLBACK");
          return NextResponse.json({ message: "邀请码无效或已用尽" }, { status: 400 });
        }
        registrationSource = "invite";
        inviterId = inc.rows[0].inviter_member_id;
      }

      await client.query(
        `INSERT INTO members (store_id, member_no, name, phone, registration_source, inviter_member_id, invite_code)
         VALUES ($1::uuid, $2, $3, $4, $5, $6::uuid, $7)`,
        [storeId, memberNo, name, phone, registrationSource, inviterId, inviteCode || null]
      );

      await client.query("COMMIT");
      return NextResponse.json({ ok: true, member_no: memberNo });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("Missing database URL") || msg.includes("Missing database")) {
      return NextResponse.json({ message: "服务器未配置数据库连接。" }, { status: 503 });
    }
    if (msg.includes("unique") || msg.includes("duplicate")) {
      return NextResponse.json({ message: "该手机号已注册" }, { status: 400 });
    }
    return NextResponse.json({ message: `注册失败：${msg}` }, { status: 500 });
  }
}
