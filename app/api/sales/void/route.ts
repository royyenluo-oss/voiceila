import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { executeVoidSaleOrder } from "@/lib/sales/void-order";

export async function POST(req: NextRequest) {
  const userId = getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ ok: false, message: "未登录" }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid JSON" }, { status: 400 });
  }

  const storeId = String(body.storeId ?? "").trim();
  const orderId = String(body.orderId ?? "").trim();
  const orderNo = String(body.orderNo ?? "").trim();
  if (!storeId || !orderId || !orderNo) {
    return NextResponse.json({ ok: false, message: "缺少 storeId、orderId 或 orderNo" }, { status: 400 });
  }

  try {
    await executeVoidSaleOrder({ userId, storeId, orderId, orderNo });
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("无权")) {
      return NextResponse.json({ ok: false, message: msg }, { status: 403 });
    }
    return NextResponse.json({ ok: false, message: msg }, { status: 400 });
  }
}
