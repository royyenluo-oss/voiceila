import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as checkoutPost } from "@/app/api/sales/checkout/route";
import { POST as voidPost } from "@/app/api/sales/void/route";
import { merchantSessionCookie } from "../helpers/cookies";
import { getInventoryStock, reseedTestData, TEST_IDS } from "../helpers/db";

describe("POST /api/sales/void", () => {
  beforeEach(async () => {
    await reseedTestData();
  });

  it("void order restores stock", async () => {
    const before = await getInventoryStock(TEST_IDS.invHighStock);
    const orderNo = `V${Date.now()}`;
    const checkoutReq = new NextRequest("http://localhost/api/sales/checkout", {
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
    const checkoutRes = await checkoutPost(checkoutReq);
    const checkoutBody = await checkoutRes.json();
    expect(checkoutRes.status).toBe(200);

    const voidReq = new NextRequest("http://localhost/api/sales/void", {
      method: "POST",
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA), "content-type": "application/json" },
      body: JSON.stringify({
        storeId: TEST_IDS.storeA,
        orderId: checkoutBody.orderId,
        orderNo,
      }),
    });
    const voidRes = await voidPost(voidReq);
    expect(voidRes.status).toBe(200);
    const stock = await getInventoryStock(TEST_IDS.invHighStock);
    expect(stock).toBe(before);
  });
});
