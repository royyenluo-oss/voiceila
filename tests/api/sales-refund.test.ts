import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as checkoutPost } from "@/app/api/sales/checkout/route";
import { POST as refundPost } from "@/app/api/sales/refund/route";
import { merchantSessionCookie } from "../helpers/cookies";
import { getInventoryStock, reseedTestData, TEST_IDS } from "../helpers/db";

async function createOrder() {
  const orderNo = `R${Date.now()}`;
  const req = new NextRequest("http://localhost/api/sales/checkout", {
    method: "POST",
    headers: { cookie: await merchantSessionCookie(TEST_IDS.userA), "content-type": "application/json" },
    body: JSON.stringify({
      storeId: TEST_IDS.storeA,
      orderNo,
      customerType: "walk_in",
      subtotal: 99,
      totalAmount: 99,
      paidCash: 99,
      lines: [
        {
          inventory_item_id: TEST_IDS.invHighStock,
          product_code: "SKU-HIGH",
          style: "高库存款",
          color: "黑色",
          size: "100",
          quantity: 1,
          unit_price: 99,
          discount_percent: 0,
          line_total: 99,
        },
      ],
    }),
  });
  const res = await checkoutPost(req);
  const body = await res.json();
  return { orderNo, orderId: body.orderId as string };
}

describe("POST /api/sales/refund", () => {
  beforeEach(async () => {
    await reseedTestData();
  });

  it("partial refund restores stock", async () => {
    const before = await getInventoryStock(TEST_IDS.invHighStock);
    const { orderNo, orderId } = await createOrder();
    const afterSale = await getInventoryStock(TEST_IDS.invHighStock);
    expect(afterSale).toBe(before - 1);

    const refundNo = `RF${Date.now()}`;
    const req = new NextRequest("http://localhost/api/sales/refund", {
      method: "POST",
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA), "content-type": "application/json" },
      body: JSON.stringify({
        storeId: TEST_IDS.storeA,
        orderNo: refundNo,
        refOrderId: orderId,
        refundTotal: 99,
        lines: [
          {
            inventory_item_id: TEST_IDS.invHighStock,
            product_code: "SKU-HIGH",
            style: "高库存款",
            color: "黑色",
            size: "100",
            return_qty: 1,
            max_qty: 1,
            unit_price: 99,
            discount_percent: 0,
            line_total: 99,
          },
        ],
      }),
    });
    const res = await refundPost(req);
    expect(res.status).toBe(200);
    const stock = await getInventoryStock(TEST_IDS.invHighStock);
    expect(stock).toBe(before);
    void orderNo;
  });
});
