import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { executeSaleRefund, type RefundLine } from "@/lib/sales/refund";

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
  const orderNo = String(body.orderNo ?? "").trim();
  const refOrderId = String(body.refOrderId ?? "").trim();
  if (!storeId || !orderNo || !refOrderId) {
    return NextResponse.json({ ok: false, message: "缺少 storeId、orderNo 或 refOrderId" }, { status: 400 });
  }

  const linesRaw = body.lines;
  if (!Array.isArray(linesRaw)) {
    return NextResponse.json({ ok: false, message: "缺少退货明细" }, { status: 400 });
  }

  const lines: RefundLine[] = linesRaw.map((row) => {
    const l = row as Record<string, unknown>;
    return {
      inventory_item_id: l.inventory_item_id ? String(l.inventory_item_id) : null,
      product_code: String(l.product_code ?? ""),
      style: String(l.style ?? ""),
      color: String(l.color ?? ""),
      size: String(l.size ?? ""),
      return_qty: Number(l.return_qty),
      max_qty: Number(l.max_qty),
      unit_price: Number(l.unit_price),
      discount_percent: Number(l.discount_percent ?? 0),
      line_total: Number(l.line_total),
    };
  });

  try {
    const result = await executeSaleRefund({
      storeId,
      userId,
      orderNo,
      refOrderId,
      salesStaff: String(body.salesStaff ?? "店员"),
      refundTotal: Number(body.refundTotal),
      lines,
    });
    return NextResponse.json({ ok: true, orderId: result.orderId, orderNo: result.orderNo });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("Missing database")) {
      return NextResponse.json({ ok: false, message: msg }, { status: 503 });
    }
    if (msg.includes("无权")) {
      return NextResponse.json({ ok: false, message: msg }, { status: 403 });
    }
    return NextResponse.json({ ok: false, message: msg }, { status: 400 });
  }
}
