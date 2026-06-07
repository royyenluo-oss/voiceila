import type { Pool } from "pg";
import { assertUserOwnsStore } from "@/lib/auth/store-access";

export type OrderListRow = {
  id: string;
  order_no: string;
  store_id: string;
  total_amount: number;
  sales_staff: string | null;
  customer_type: string;
  member_id: string | null;
  created_at: string;
  order_kind: string;
  lifecycle_status: string | null;
  paid_cash: number;
  paid_alipay: number;
  paid_wechat: number;
  paid_card: number;
  points_deduct_amount: number;
  coupon_discount: number;
};

export type ListOrdersParams = {
  storeId: string;
  userId: string;
  page: number;
  pageSize: number;
  dateFrom?: string;
  dateTo?: string;
  staffFilter?: string;
  memberFilter?: string;
};

export type ListOrdersResult = {
  orders: OrderListRow[];
  total: number;
  refundMap: Record<string, number>;
};

const ORDER_SELECT = `o.id, o.order_no, o.store_id, o.total_amount, o.sales_staff, o.customer_type, o.member_id,
  o.created_at, o.order_kind, o.lifecycle_status, o.paid_cash, o.paid_alipay, o.paid_wechat, o.paid_card,
  o.points_deduct_amount, o.coupon_discount`;

export async function listOrders(pool: Pool, params: ListOrdersParams): Promise<ListOrdersResult> {
  await assertUserOwnsStore(pool, params.userId, params.storeId);

  const page = Math.max(0, params.page);
  const pageSize = Math.min(100, Math.max(1, params.pageSize));
  const offset = page * pageSize;

  const conditions: string[] = ["o.store_id = $1::uuid"];
  const values: unknown[] = [params.storeId];
  let idx = 2;

  if (params.dateFrom) {
    conditions.push(`o.created_at >= $${idx}::timestamptz`);
    values.push(new Date(params.dateFrom).toISOString());
    idx++;
  }
  if (params.dateTo) {
    const end = new Date(params.dateTo);
    end.setHours(23, 59, 59, 999);
    conditions.push(`o.created_at <= $${idx}::timestamptz`);
    values.push(end.toISOString());
    idx++;
  }
  if (params.staffFilter?.trim()) {
    conditions.push(`o.sales_staff ILIKE $${idx}`);
    values.push(`%${params.staffFilter.trim()}%`);
    idx++;
  }
  const memberPat = params.memberFilter?.trim();
  if (memberPat) {
    conditions.push(`o.member_id IN (
      SELECT id FROM members WHERE store_id = $1::uuid
        AND (phone ILIKE $${idx} OR member_no ILIKE $${idx} OR name ILIKE $${idx})
    )`);
    values.push(`%${memberPat}%`);
    idx++;
  }

  const where = conditions.join(" AND ");

  const countR = await pool.query<{ c: string }>(
    `SELECT COUNT(*)::text AS c FROM sales_orders o WHERE ${where}`,
    values
  );
  const total = Number(countR.rows[0]?.c ?? 0);

  const listR = await pool.query<OrderListRow>(
    `SELECT ${ORDER_SELECT}
     FROM sales_orders o
     WHERE ${where}
     ORDER BY o.created_at DESC
     LIMIT $${idx} OFFSET $${idx + 1}`,
    [...values, pageSize, offset]
  );

  const orders = listR.rows.map((r) => ({
    ...r,
    total_amount: Number(r.total_amount),
    paid_cash: Number(r.paid_cash),
    paid_alipay: Number(r.paid_alipay),
    paid_wechat: Number(r.paid_wechat),
    paid_card: Number(r.paid_card),
    points_deduct_amount: Number(r.points_deduct_amount),
    coupon_discount: Number(r.coupon_discount),
  }));

  const saleIds = orders.filter((o) => o.order_kind === "sale").map((o) => o.id);
  const refundMap: Record<string, number> = {};
  if (saleIds.length) {
    const refR = await pool.query<{ ref_order_id: string; amt: string }>(
      `SELECT ref_order_id, COALESCE(SUM(total_amount), 0)::text AS amt
       FROM sales_orders
       WHERE store_id = $1::uuid AND order_kind = 'refund' AND ref_order_id = ANY($2::uuid[])
       GROUP BY ref_order_id`,
      [params.storeId, saleIds]
    );
    refR.rows.forEach((row) => {
      refundMap[row.ref_order_id] = Number(row.amt);
    });
  }

  return { orders, total, refundMap };
}
