import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { getPool } from "@/lib/db/pool";
import { listOrders } from "@/lib/orders/list-orders";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ ok: false, message: "未登录" }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const storeId = sp.get("storeId")?.trim() ?? "";
  if (!storeId) {
    return NextResponse.json({ ok: false, message: "缺少 storeId" }, { status: 400 });
  }

  const page = Math.max(0, Number(sp.get("page") ?? 0) || 0);
  const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize") ?? 50) || 50));

  try {
    const result = await listOrders(getPool(), {
      storeId,
      userId,
      page,
      pageSize,
      dateFrom: sp.get("dateFrom") ?? undefined,
      dateTo: sp.get("dateTo") ?? undefined,
      staffFilter: sp.get("staff") ?? undefined,
      memberFilter: sp.get("member") ?? undefined,
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("无权")) {
      return NextResponse.json({ ok: false, message: msg }, { status: 403 });
    }
    return NextResponse.json({ ok: false, message: msg }, { status: 400 });
  }
}
