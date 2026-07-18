import type { PoolClient } from "pg";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { getStorePaymentConfig, isStoreWechatMicropayActive } from "@/lib/store-payment-config";
import {
  assertWechatPaymentForCheckout,
} from "@/lib/wechat-pay/micropay-service";
import { isAlipayBarActive } from "@/lib/alipay/config";
import { assertAlipayPaymentForCheckout } from "@/lib/alipay/alipay-payment-shared";

export type CheckoutLine = {
  inventory_item_id: string;
  product_code: string;
  style: string;
  color: string;
  size: string;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  line_total: number;
};

export type CheckoutInput = {
  storeId: string;
  userId: string;
  orderNo: string;
  customerType: "walk_in" | "member";
  memberId: string | null;
  salesMode: "retail" | "wholesale";
  salesStaff: string;
  subtotal: number;
  pointsUsed: number;
  pointsDeductAmount: number;
  couponId: string | null;
  couponDiscount: number;
  totalAmount: number;
  balanceDeductAmount: number;
  roundingDelta: number;
  receivableRaw: number;
  paidCash: number;
  paidAlipay: number;
  paidWechat: number;
  paidCard: number;
  lines: CheckoutLine[];
  wechatPaymentId?: string | null;
  alipayPaymentId?: string | null;
};

export type CheckoutResult = { orderId: string; orderNo: string };

async function consumeFifoBatchesTx(client: PoolClient, inventoryItemId: string, qty: number): Promise<void> {
  if (qty <= 0) return;
  let need = qty;
  const batches = await client.query<{ id: string; qty_remaining: number }>(
    `SELECT id, qty_remaining FROM inventory_batches
     WHERE inventory_item_id = $1::uuid AND qty_remaining > 0
     ORDER BY received_at ASC
     FOR UPDATE`,
    [inventoryItemId]
  );
  for (const b of batches.rows) {
    if (need <= 0) break;
    const remaining = Number(b.qty_remaining);
    const take = Math.min(remaining, need);
    await client.query(`UPDATE inventory_batches SET qty_remaining = $1 WHERE id = $2::uuid`, [
      remaining - take,
      b.id,
    ]);
    need -= take;
  }
  if (need > 0) {
    throw new Error("批次库存不足，请核对 FIFO 批次");
  }
}

export async function executeSaleCheckout(input: CheckoutInput): Promise<CheckoutResult> {
  const pool = getPool();
  await assertUserOwnsStore(pool, input.userId, input.storeId);

  if (!input.lines.length) {
    throw new Error("请添加至少一件商品");
  }

  for (const l of input.lines) {
    if (l.quantity < 1 || !Number.isInteger(l.quantity)) {
      throw new Error("商品数量须为正整数");
    }
  }

  const storePayCfg = await getStorePaymentConfig(pool, input.storeId);
  const micropayActive = storePayCfg ? isStoreWechatMicropayActive(storePayCfg) : false;
  const alipayBarActive = await isAlipayBarActive(pool);
  if (input.paidWechat > 0 && micropayActive) {
    if (!input.wechatPaymentId?.trim()) {
      throw new Error("请先点击「微信收款」扫描顾客付款码");
    }
    await assertWechatPaymentForCheckout(pool, {
      paymentId: input.wechatPaymentId.trim(),
      storeId: input.storeId,
      expectedAmountYuan: input.paidWechat,
    });
  }

  if (input.paidAlipay > 0 && alipayBarActive) {
    if (!input.alipayPaymentId?.trim()) {
      throw new Error("请先点击「支付宝收款」扫描顾客付款码");
    }
    await assertAlipayPaymentForCheckout(pool, {
      paymentId: input.alipayPaymentId.trim(),
      storeId: input.storeId,
      expectedAmountYuan: input.paidAlipay,
    });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const itemIds = [...new Set(input.lines.map((l) => l.inventory_item_id))];
    const invCheck = await client.query(
      `SELECT id FROM inventory_items WHERE store_id = $1::uuid AND id = ANY($2::uuid[])`,
      [input.storeId, itemIds]
    );
    if (invCheck.rowCount !== itemIds.length) {
      throw new Error("存在无效或不属于本门店的库存行");
    }

    // 服务端金额重算（P1.8）：从数据库重新读取价格，拒绝客户端篡改
    const priceRows = await client.query<{ id: string; sale_price: number }>(
      `SELECT id, sale_price FROM inventory_items WHERE id = ANY($1::uuid[])`,
      [itemIds]
    );
    const priceMap = new Map(priceRows.rows.map((r) => [r.id, Number(r.sale_price)]));
    let serverSubtotal = 0;
    for (const l of input.lines) {
      const dbPrice = priceMap.get(l.inventory_item_id);
      if (dbPrice == null) throw new Error("库存行价格缺失");
      const expectedLineTotal =
        Math.round(dbPrice * l.quantity * (1 - (l.discount_percent ?? 0) / 100) * 100) / 100;
      if (Math.abs(expectedLineTotal - l.line_total) > 0.02) {
        throw new Error(`商品 ${l.product_code} 金额不匹配`);
      }
      serverSubtotal += expectedLineTotal;
    }
    if (Math.abs(serverSubtotal - input.subtotal) > 0.02) {
      throw new Error("订单小计金额不匹配");
    }

    if (input.memberId) {
      const mr = await client.query(`SELECT id FROM members WHERE id = $1::uuid AND store_id = $2::uuid`, [
        input.memberId,
        input.storeId,
      ]);
      if (!mr.rows[0]) throw new Error("会员不存在或不属于本门店");
    }

    if (input.couponId) {
      const cr = await client.query(
        `UPDATE coupons SET used_count = used_count + 1
         WHERE id = $1::uuid AND store_id = $2::uuid AND active = true
           AND (max_uses IS NULL OR used_count < max_uses)
         RETURNING id`,
        [input.couponId, input.storeId]
      );
      if (!cr.rows[0]) throw new Error("优惠券不可用或已用尽");
    }

    const orderIns = await client.query<{ id: string }>(
      `INSERT INTO sales_orders (
        store_id, order_no, customer_type, member_id, sales_mode, sales_staff,
        subtotal, points_used, points_deduct_amount, coupon_id, coupon_discount,
        total_amount, balance_deduct_amount, rounding_delta, receivable_raw,
        paid_cash, paid_alipay, paid_wechat, paid_card,
        order_kind, ref_order_id, status
      ) VALUES (
        $1::uuid, $2, $3, $4::uuid, $5, $6,
        $7, $8, $9, $10::uuid, $11,
        $12, $13, $14, $15,
        $16, $17, $18, $19,
        'sale', NULL, 'completed'
      ) RETURNING id`,
      [
        input.storeId,
        input.orderNo,
        input.customerType,
        input.customerType === "member" ? input.memberId : null,
        input.salesMode,
        input.salesStaff || "店员",
        input.subtotal,
        input.pointsUsed,
        input.pointsDeductAmount,
        input.couponId,
        input.couponDiscount,
        input.totalAmount,
        input.balanceDeductAmount,
        input.roundingDelta,
        input.receivableRaw,
        input.paidCash,
        input.paidAlipay,
        input.paidWechat,
        input.paidCard,
      ]
    );
    const orderId = orderIns.rows[0]?.id;
    if (!orderId) throw new Error("创建订单失败");

    for (const l of input.lines) {
      await client.query(
        `INSERT INTO sales_order_items (
          store_id, order_id, inventory_item_id, product_code, style, color, size,
          quantity, unit_price, discount_percent, line_total
        ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          input.storeId,
          orderId,
          l.inventory_item_id,
          l.product_code,
          l.style,
          l.color,
          l.size,
          l.quantity,
          l.unit_price,
          l.discount_percent,
          l.line_total,
        ]
      );
    }

    const qtyByInv = new Map<string, number>();
    for (const l of input.lines) {
      qtyByInv.set(l.inventory_item_id, (qtyByInv.get(l.inventory_item_id) ?? 0) + l.quantity);
    }

    const nowIso = new Date().toISOString();
    for (const [invId, qty] of qtyByInv) {
      const upd = await client.query(
        `UPDATE inventory_items
         SET current_stock = current_stock - $1,
             updated_at = $2,
             last_sale_at = $2
         WHERE id = $3::uuid AND store_id = $4::uuid AND current_stock >= $1
         RETURNING id`,
        [qty, nowIso, invId, input.storeId]
      );
      if (upd.rowCount !== 1) {
        throw new Error("库存不足或并发冲突，请刷新后重试");
      }
      await consumeFifoBatchesTx(client, invId, qty);
    }

    if (input.memberId && input.customerType === "member" && input.balanceDeductAmount > 0) {
      const br = await client.query(
        `UPDATE members SET balance = balance - $1
         WHERE id = $2::uuid AND store_id = $3::uuid AND balance >= $1
         RETURNING id`,
        [input.balanceDeductAmount, input.memberId, input.storeId]
      );
      if (!br.rows[0]) throw new Error("会员余额不足");
      await client.query(
        `INSERT INTO member_transactions (
          store_id, member_id, txn_type, points_delta, amount_delta, related_order_id, note
        ) VALUES ($1::uuid, $2::uuid, 'balance_sub', 0, $3, $4::uuid, $5)`,
        [
          input.storeId,
          input.memberId,
          -input.balanceDeductAmount,
          orderId,
          `订单${input.orderNo} 余额抵扣`,
        ]
      );
    }

    if (input.memberId && input.pointsUsed > 0) {
      const pr = await client.query(
        `UPDATE members SET points_balance = points_balance - $1
         WHERE id = $2::uuid AND store_id = $3::uuid AND points_balance >= $1
         RETURNING id`,
        [input.pointsUsed, input.memberId, input.storeId]
      );
      if (!pr.rows[0]) throw new Error("会员积分不足");
      await client.query(
        `INSERT INTO member_transactions (
          store_id, member_id, txn_type, points_delta, amount_delta, related_order_id, note
        ) VALUES ($1::uuid, $2::uuid, 'points_sub', $3, 0, $4::uuid, $5)`,
        [input.storeId, input.memberId, -input.pointsUsed, orderId, `订单${input.orderNo} 积分抵扣`]
      );
    }

    if (input.memberId && input.customerType === "member") {
      await client.query(
        `INSERT INTO member_transactions (
          store_id, member_id, txn_type, points_delta, amount_delta, related_order_id, note
        ) VALUES ($1::uuid, $2::uuid, 'consume', 0, $3, $4::uuid, $5)`,
        [input.storeId, input.memberId, input.totalAmount, orderId, `消费单 ${input.orderNo}`]
      );
      await client.query(`UPDATE members SET last_purchase_at = now() WHERE id = $1::uuid`, [input.memberId]);
    }

    if (input.wechatPaymentId?.trim()) {
      const bind = await client.query(
        `UPDATE payment_transactions SET sales_order_id = $2::uuid, sales_order_no = $3, updated_at = now()
         WHERE id = $1::uuid AND sales_order_id IS NULL
         RETURNING id`,
        [input.wechatPaymentId.trim(), orderId, input.orderNo]
      );
      if (!bind.rows[0]) throw new Error("微信收款记录绑定失败");
    }

    if (input.alipayPaymentId?.trim()) {
      const bind = await client.query(
        `UPDATE payment_transactions SET sales_order_id = $2::uuid, sales_order_no = $3, updated_at = now()
         WHERE id = $1::uuid AND sales_order_id IS NULL
         RETURNING id`,
        [input.alipayPaymentId.trim(), orderId, input.orderNo]
      );
      if (!bind.rows[0]) throw new Error("支付宝收款记录绑定失败");
    }

    await client.query("COMMIT");
    return { orderId, orderNo: input.orderNo };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}
