import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";

type VoidOrderInput = {
  userId: string;
  storeId: string;
  orderId: string;
  orderNo: string;
};

export async function executeVoidSaleOrder(input: VoidOrderInput): Promise<void> {
  const pool = getPool();
  await assertUserOwnsStore(pool, input.userId, input.storeId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const orderR = await client.query<{ order_kind: string; lifecycle_status: string }>(
      `SELECT order_kind, lifecycle_status
       FROM sales_orders
       WHERE id = $1::uuid AND store_id = $2::uuid
       FOR UPDATE`,
      [input.orderId, input.storeId]
    );
    const order = orderR.rows[0];
    if (!order) throw new Error("订单不存在");
    if (order.order_kind !== "sale") throw new Error("仅销售单可作废");
    if (order.lifecycle_status === "voided") throw new Error("订单已作废");

    const linesR = await client.query<{ inventory_item_id: string | null; quantity: number }>(
      `SELECT inventory_item_id, quantity
       FROM sales_order_items
       WHERE order_id = $1::uuid`,
      [input.orderId]
    );

    for (const line of linesR.rows) {
      if (!line.inventory_item_id) continue;
      const qty = Number(line.quantity);
      if (qty <= 0) continue;
      const upd = await client.query(
        `UPDATE inventory_items
         SET current_stock = current_stock + $1, updated_at = now()
         WHERE id = $2::uuid AND store_id = $3::uuid
         RETURNING id`,
        [qty, line.inventory_item_id, input.storeId]
      );
      if (upd.rowCount !== 1) throw new Error("库存回补失败");
      await client.query(
        `INSERT INTO stock_adjustments (store_id, inventory_item_id, delta_qty, reason, adj_type)
         VALUES ($1::uuid, $2::uuid, $3, $4, 'sale_void')`,
        [input.storeId, line.inventory_item_id, qty, `订单作废 ${input.orderNo}`]
      );
    }

    await client.query(
      `UPDATE sales_orders
       SET lifecycle_status = 'voided'
       WHERE id = $1::uuid AND store_id = $2::uuid`,
      [input.orderId, input.storeId]
    );

    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
