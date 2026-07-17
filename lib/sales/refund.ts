import type { PoolClient } from "pg";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { executeAlipayRefundForSale } from "@/lib/alipay/refund-service";

export type RefundLine = {
  inventory_item_id: string | null;
  product_code: string;
  style: string;
  color: string;
  size: string;
  return_qty: number;
  max_qty: number;
  unit_price: number;
  discount_percent: number;
  line_total: number;
};

export type RefundInput = {
  storeId: string;
  userId: string;
  orderNo: string;
  refOrderId: string;
  salesStaff: string;
  refundTotal: number;
  lines: RefundLine[];
};

export type RefundResult = {
  orderId: string;
  orderNo: string;
  alipayGatewayRefunded?: boolean;
  alipayRefundAmount?: number;
  gatewayMessage?: string;
};

async function addReturnBatchTx(
  client: PoolClient,
  storeId: string,
  inventoryItemId: string,
  qty: number,
  unitCost: number,
  note: string
) {
  if (qty <= 0) return;
  await client.query(
    `INSERT INTO inventory_batches (
      store_id, inventory_item_id, qty_initial, qty_remaining, unit_cost, received_at, note
    ) VALUES ($1::uuid, $2::uuid, $3, $3, $4, now(), $5)`,
    [storeId, inventoryItemId, qty, unitCost, note]
  );
}

export async function executeSaleRefund(input: RefundInput): Promise<RefundResult> {
  const pool = getPool();
  await assertUserOwnsStore(pool, input.userId, input.storeId);

  const active = input.lines.filter((l) => l.return_qty > 0);
  if (!active.length) throw new Error("请至少填写一条退货数量");

  for (const l of active) {
    if (l.return_qty > l.max_qty || l.return_qty < 1 || !Number.isInteger(l.return_qty)) {
      throw new Error("退货数量不合法");
    }
  }

  const client = await pool.connect();
  let gatewaySplit = { alipayAmount: 0, cashAmount: input.refundTotal, gatewayRefunded: false, message: "" as string | undefined };
  try {
    const origPreview = await pool.query<{ paid_alipay: number }>(
      `SELECT paid_alipay FROM sales_orders WHERE id = $1::uuid AND store_id = $2::uuid`,
      [input.refOrderId, input.storeId]
    );
    const paidAlipayOnOrig = Number(origPreview.rows[0]?.paid_alipay ?? 0);
    if (paidAlipayOnOrig > 0) {
      const gw = await executeAlipayRefundForSale(pool, {
        storeId: input.storeId,
        refOrderId: input.refOrderId,
        paidAlipayOnOrig,
        refundTotal: input.refundTotal,
        reason: `退货单 ${input.orderNo}`,
      });
      gatewaySplit = {
        alipayAmount: gw.alipayAmount,
        cashAmount: gw.cashAmount,
        gatewayRefunded: gw.gatewayRefunded,
        message: gw.message,
      };
    }
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : "支付宝退款失败");
  }

  try {
    await client.query("BEGIN");

    const orig = await client.query<{ id: string; order_kind: string }>(
      `SELECT id, order_kind FROM sales_orders
       WHERE id = $1::uuid AND store_id = $2::uuid FOR UPDATE`,
      [input.refOrderId, input.storeId]
    );
    if (!orig.rows[0]) throw new Error("原销售单不存在");
    if (orig.rows[0].order_kind !== "sale") throw new Error("仅支持对销售单退货");

    const orderIns = await client.query<{ id: string }>(
      `INSERT INTO sales_orders (
        store_id, order_no, customer_type, member_id, sales_mode, sales_staff,
        subtotal, points_used, points_deduct_amount, coupon_id, coupon_discount,
        total_amount, paid_cash, paid_alipay, paid_wechat, paid_card,
        order_kind, ref_order_id, status
      ) VALUES (
        $1::uuid, $2, 'walk_in', NULL, 'retail', $3,
        $4, 0, 0, NULL, 0,
        $4, $6, $7, 0, 0,
        'refund', $5::uuid, 'completed'
      ) RETURNING id`,
      [
        input.storeId,
        input.orderNo,
        input.salesStaff || "店员",
        input.refundTotal,
        input.refOrderId,
        gatewaySplit.cashAmount,
        gatewaySplit.alipayAmount,
      ]
    );
    const newOrderId = orderIns.rows[0]?.id;
    if (!newOrderId) throw new Error("退货单创建失败");

    for (const l of active) {
      await client.query(
        `INSERT INTO sales_order_items (
          store_id, order_id, inventory_item_id, product_code, style, color, size,
          quantity, unit_price, discount_percent, line_total
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          input.storeId,
          newOrderId,
          l.inventory_item_id,
          l.product_code,
          l.style,
          l.color,
          l.size,
          l.return_qty,
          l.unit_price,
          l.discount_percent,
          l.line_total,
        ]
      );

      if (!l.inventory_item_id) continue;

      const inv = await client.query<{ cost_price: number }>(
        `UPDATE inventory_items
         SET current_stock = current_stock + $1, updated_at = now()
         WHERE id = $2::uuid AND store_id = $3::uuid
         RETURNING cost_price`,
        [l.return_qty, l.inventory_item_id, input.storeId]
      );
      if (inv.rowCount !== 1) throw new Error("库存回补失败");
      const cost = Number(inv.rows[0]?.cost_price ?? 0);
      await addReturnBatchTx(
        client,
        input.storeId,
        l.inventory_item_id,
        l.return_qty,
        cost,
        `退货入库 ${input.orderNo}`
      );
    }

    await client.query("COMMIT");
    return {
      orderId: newOrderId,
      orderNo: input.orderNo,
      alipayGatewayRefunded: gatewaySplit.gatewayRefunded,
      alipayRefundAmount: gatewaySplit.alipayAmount,
      gatewayMessage: gatewaySplit.message,
    };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
