import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { requireAdminApi, withAdminActivity } from "@/lib/platform/admin-api-auth";
import { listAllSubscriptionOrders } from "@/lib/billing/subscription-service";
import { formatFenYuan } from "@/lib/billing/plans";
import { refundSubscriptionOrder } from "@/lib/billing/checkout";

export async function GET(req: NextRequest) {
  const auth = await requireAdminApi(req);
  if (!auth.ok) return auth.response;
  const status = req.nextUrl.searchParams.get("status")?.trim() || undefined;
  const rows = await listAllSubscriptionOrders(getPool(), { status, limit: 100 });
  return withAdminActivity(
    jsonOk({
      items: rows.map((o) => ({
        id: o.id,
        orderNo: o.order_no,
        transactionId: o.transaction_id,
        outTradeNo: o.out_trade_no,
        serviceLabel: o.service_label,
        planId: o.plan_id,
        cycle: o.billing_cycle,
        amountFen: o.amount_fen,
        amountYuan: formatFenYuan(Number(o.amount_fen)),
        refundedFen: o.refunded_fen,
        status: o.status,
        payChannel: o.pay_channel,
        startsAt: o.starts_at,
        endsAt: o.ends_at,
        paidAt: o.paid_at,
        shopName: o.shop_name,
        contactPhone: o.contact_phone,
        referrerName: o.referrer_name,
        referrerPhone: o.referrer_phone,
        commissionFen: o.commission_fen,
        commissionStatus: o.commission_status,
        errorMessage: o.error_message,
        createdAt: o.created_at,
      })),
    })
  );
}

export async function POST(req: NextRequest) {
  const auth = await requireAdminApi(req, { superOnly: true });
  if (!auth.ok) return auth.response;
  let body: { action?: string; orderId?: string; mode?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }
  if (body.action !== "refund" || !body.orderId) return jsonErr("参数错误");
  const mode = body.mode === "prorated" ? "prorated" : "full";
  const pool = getPool();
  const staff = await pool.query<{ id: string }>(
    `SELECT id FROM platform_admins WHERE phone = $1 LIMIT 1`,
    [auth.phone]
  );
  try {
    const r = await refundSubscriptionOrder(pool, {
      orderId: body.orderId,
      mode,
      staffId: staff.rows[0]?.id ?? null,
    });
    return withAdminActivity(jsonOk(r));
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "退款失败", 400);
  }
}
