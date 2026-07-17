import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/sales/checkout/route";
import { merchantSessionCookie } from "../helpers/cookies";
import { getInventoryStock, getTestPool, reseedTestData, TEST_IDS } from "../helpers/db";

function orderNo() {
  return `T${Date.now()}${Math.floor(Math.random() * 1000)}`;
}

function checkoutBody(overrides: Record<string, unknown> = {}) {
  return {
    storeId: TEST_IDS.storeA,
    orderNo: orderNo(),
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
    ...overrides,
  };
}

describe("POST /api/sales/checkout", () => {
  beforeEach(async () => {
    await reseedTestData();
  });

  it("returns 401 without session", async () => {
    const req = new NextRequest("http://localhost/api/sales/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(checkoutBody()),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("returns 400 for invalid JSON", async () => {
    const req = new NextRequest("http://localhost/api/sales/checkout", {
      method: "POST",
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA), "content-type": "application/json" },
      body: "not-json",
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("checkout deducts inventory", async () => {
    const before = await getInventoryStock(TEST_IDS.invHighStock);
    const req = new NextRequest("http://localhost/api/sales/checkout", {
      method: "POST",
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA), "content-type": "application/json" },
      body: JSON.stringify(checkoutBody()),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    const after = await getInventoryStock(TEST_IDS.invHighStock);
    expect(after).toBe(before - 1);
  });

  it("A-01: rejects when stock insufficient", async () => {
    const req = new NextRequest("http://localhost/api/sales/checkout", {
      method: "POST",
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA), "content-type": "application/json" },
      body: JSON.stringify(
        checkoutBody({
          lines: [
            {
              inventory_item_id: TEST_IDS.invLowStock,
              product_code: "SKU-LOW",
              style: "低库存款",
              color: "白色",
              size: "110",
              quantity: 5,
              unit_price: 59,
              discount_percent: 0,
              line_total: 295,
            },
          ],
          subtotal: 295,
          totalAmount: 295,
          paidCash: 295,
        })
      ),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("A-02: concurrent checkout does not oversell low stock", async () => {
    const body1 = checkoutBody({
      lines: [
        {
          inventory_item_id: TEST_IDS.invLowStock,
          product_code: "SKU-LOW",
          style: "低库存款",
          color: "白色",
          size: "110",
          quantity: 1,
          unit_price: 59,
          discount_percent: 0,
          line_total: 59,
        },
      ],
      subtotal: 59,
      totalAmount: 59,
      paidCash: 59,
    });
    const body2 = { ...checkoutBody(), ...body1, orderNo: orderNo() };
    const cookie = await merchantSessionCookie(TEST_IDS.userA);

    const mkReq = (body: object) =>
      new NextRequest("http://localhost/api/sales/checkout", {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      });

    const [r1, r2] = await Promise.all([POST(mkReq(body1)), POST(mkReq(body2))]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 400]);
    const stock = await getInventoryStock(TEST_IDS.invLowStock);
    expect(stock).toBeGreaterThanOrEqual(0);
    expect(stock).toBeLessThanOrEqual(1);
  });

  it("边界: rejects negative quantity via route", async () => {
    const req = new NextRequest("http://localhost/api/sales/checkout", {
      method: "POST",
      headers: { cookie: await merchantSessionCookie(TEST_IDS.userA), "content-type": "application/json" },
      body: JSON.stringify(
        checkoutBody({
          lines: [
            {
              inventory_item_id: TEST_IDS.invHighStock,
              product_code: "SKU-HIGH",
              style: "高库存款",
              color: "黑色",
              size: "100",
              quantity: -1,
              unit_price: 99,
              discount_percent: 0,
              line_total: -99,
            },
          ],
        })
      ),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });
});
