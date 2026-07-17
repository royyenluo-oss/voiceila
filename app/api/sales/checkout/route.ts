import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { getPool } from "@/lib/db/pool";
import { logMerchantOperationFailureSafe } from "@/lib/platform/merchant-audit";
import { executeSaleCheckout, type CheckoutLine } from "@/lib/sales/checkout";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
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
  if (!storeId || !orderNo) {
    return NextResponse.json({ ok: false, message: "缺少 storeId 或 orderNo" }, { status: 400 });
  }

  const linesRaw = body.lines;
  if (!Array.isArray(linesRaw) || linesRaw.length === 0) {
    return NextResponse.json({ ok: false, message: "请添加至少一件商品" }, { status: 400 });
  }

  const lines: CheckoutLine[] = linesRaw.map((row) => {
    const l = row as Record<string, unknown>;
    return {
      inventory_item_id: String(l.inventory_item_id ?? ""),
      product_code: String(l.product_code ?? ""),
      style: String(l.style ?? ""),
      color: String(l.color ?? ""),
      size: String(l.size ?? ""),
      quantity: Number(l.quantity),
      unit_price: Number(l.unit_price),
      discount_percent: Number(l.discount_percent ?? 0),
      line_total: Number(l.line_total),
    };
  });

  const customerType = body.customerType === "member" ? "member" : "walk_in";
  const memberId = body.memberId ? String(body.memberId) : null;
  const pool = getPool();

  try {
    const result = await executeSaleCheckout({
      storeId,
      userId,
      orderNo,
      customerType,
      memberId: customerType === "member" ? memberId : null,
      salesMode: body.salesMode === "wholesale" ? "wholesale" : "retail",
      salesStaff: String(body.salesStaff ?? "店员"),
      subtotal: Number(body.subtotal),
      pointsUsed: Number(body.pointsUsed ?? 0),
      pointsDeductAmount: Number(body.pointsDeductAmount ?? 0),
      couponId: body.couponId ? String(body.couponId) : null,
      couponDiscount: Number(body.couponDiscount ?? 0),
      totalAmount: Number(body.totalAmount),
      balanceDeductAmount: Number(body.balanceDeductAmount ?? 0),
      roundingDelta: Number(body.roundingDelta ?? 0),
      receivableRaw: Number(body.receivableRaw ?? 0),
      paidCash: Number(body.paidCash ?? 0),
      paidAlipay: Number(body.paidAlipay ?? 0),
      paidWechat: Number(body.paidWechat ?? 0),
      paidCard: Number(body.paidCard ?? 0),
      wechatPaymentId: body.wechatPaymentId ? String(body.wechatPaymentId) : null,
      alipayPaymentId: body.alipayPaymentId ? String(body.alipayPaymentId) : null,
      lines,
    });
    return NextResponse.json({ ok: true, orderId: result.orderId, orderNo: result.orderNo });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    let status = 400;
    if (msg.includes("Missing database")) status = 503;
    else if (msg.includes("无权")) status = 403;
    logMerchantOperationFailureSafe(pool, {
      action: "sales_checkout_fail",
      userId,
      storeId,
      orderNo,
      message: msg,
      httpStatus: status,
    });
    return NextResponse.json({ ok: false, message: msg }, { status });
  }
}
