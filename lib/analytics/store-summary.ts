import type { Pool } from "pg";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { resolveStoreAiAdvice } from "@/lib/analytics/ai-advice";

export type AnalyticsSummary = {
  memberNew: number;
  memberTotal: number;
  salesSum: number;
  salesCount: number;
  todaySalesSum: number;
  todaySalesQty: number;
  todayOrderCount: number;
  yesterdaySalesSum: number;
  yesterdayOrderCount: number;
  monthSalesSum: number;
  prevMonthSalesSum: number;
  invQty: number;
  invCost: number;
  topProducts: { name: string; qty: number; code: string }[];
  topProductsHot: { name: string; qty: number; code: string; revenue: number }[];
  salesTrend7d: { label: string; amount: number }[];
  marginRows: {
    itemId: string;
    name: string;
    qtySold: number;
    revenue: number;
    cogs: number;
    gross: number;
    marginPct: number;
  }[];
  turnoverRows: {
    itemId: string;
    name: string;
    stock: number;
    sold: number;
    turnoverDays: number | null;
  }[];
  lowStockItems: { name: string; code: string; stock: number; safe: number }[];
  aiText: string;
};

const CODE_EXPR = `COALESCE(NULLIF(TRIM(product_code), ''), style)`;

export async function fetchStoreAnalyticsSummary(
  pool: Pool,
  userId: string,
  storeId: string,
  rangeDays: number,
  storeName: string
): Promise<AnalyticsSummary> {
  await assertUserOwnsStore(pool, userId, storeId);

  const since = new Date();
  since.setDate(since.getDate() - rangeDays);
  const sinceIso = since.toISOString();

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayIso = todayStart.toISOString();

  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);
  const yesterdayIso = yesterdayStart.toISOString();

  const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
  const monthIso = monthStart.toISOString();
  const prevMonthStart = new Date(todayStart.getFullYear(), todayStart.getMonth() - 1, 1);
  const prevMonthIso = prevMonthStart.toISOString();

  const trendStart = new Date(todayStart);
  trendStart.setDate(trendStart.getDate() - 6);
  const trendIso = trendStart.toISOString();

  const WEEKDAY = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

  const [
    memberR,
    salesR,
    todaySalesR,
    todayQtyR,
    todayOrderR,
    yesterdaySalesR,
    yesterdayOrderR,
    monthSalesR,
    prevMonthSalesR,
    trendR,
    invR,
    topR,
    salesByCodeR,
    invByCodeR,
    lowStockR,
  ] =
    await Promise.all([
      pool.query<{ new_c: string; total_c: string }>(
        `SELECT
           COUNT(*) FILTER (WHERE created_at >= $2::timestamptz)::text AS new_c,
           COUNT(*)::text AS total_c
         FROM members WHERE store_id = $1::uuid`,
        [storeId, sinceIso]
      ),
      pool.query<{ s: string; c: string }>(
        `SELECT COALESCE(SUM(total_amount), 0)::text AS s, COUNT(*)::text AS c
         FROM sales_orders
         WHERE store_id = $1::uuid AND order_kind = 'sale' AND created_at >= $2::timestamptz`,
        [storeId, sinceIso]
      ),
      pool.query<{ s: string }>(
        `SELECT COALESCE(SUM(total_amount), 0)::text AS s
         FROM sales_orders
         WHERE store_id = $1::uuid AND order_kind = 'sale' AND created_at >= $2::timestamptz`,
        [storeId, todayIso]
      ),
      pool.query<{ q: string }>(
        `SELECT COALESCE(SUM(soi.quantity), 0)::text AS q
         FROM sales_order_items soi
         INNER JOIN sales_orders o ON o.id = soi.order_id
         WHERE o.store_id = $1::uuid AND o.order_kind = 'sale' AND o.created_at >= $2::timestamptz`,
        [storeId, todayIso]
      ),
      pool.query<{ c: string }>(
        `SELECT COUNT(*)::text AS c
         FROM sales_orders
         WHERE store_id = $1::uuid AND order_kind = 'sale'
           AND created_at >= $2::timestamptz`,
        [storeId, todayIso]
      ),
      pool.query<{ s: string }>(
        `SELECT COALESCE(SUM(total_amount), 0)::text AS s
         FROM sales_orders
         WHERE store_id = $1::uuid AND order_kind = 'sale'
           AND created_at >= $2::timestamptz AND created_at < $3::timestamptz`,
        [storeId, yesterdayIso, todayIso]
      ),
      pool.query<{ c: string }>(
        `SELECT COUNT(*)::text AS c
         FROM sales_orders
         WHERE store_id = $1::uuid AND order_kind = 'sale'
           AND created_at >= $2::timestamptz AND created_at < $3::timestamptz`,
        [storeId, yesterdayIso, todayIso]
      ),
      pool.query<{ s: string }>(
        `SELECT COALESCE(SUM(total_amount), 0)::text AS s
         FROM sales_orders
         WHERE store_id = $1::uuid AND order_kind = 'sale' AND created_at >= $2::timestamptz`,
        [storeId, monthIso]
      ),
      pool.query<{ s: string }>(
        `SELECT COALESCE(SUM(total_amount), 0)::text AS s
         FROM sales_orders
         WHERE store_id = $1::uuid AND order_kind = 'sale'
           AND created_at >= $2::timestamptz AND created_at < $3::timestamptz`,
        [storeId, prevMonthIso, monthIso]
      ),
      pool.query<{ d: Date; s: string }>(
        `SELECT date_trunc('day', created_at)::date AS d, COALESCE(SUM(total_amount), 0)::text AS s
         FROM sales_orders
         WHERE store_id = $1::uuid AND order_kind = 'sale' AND created_at >= $2::timestamptz
         GROUP BY 1
         ORDER BY 1`,
        [storeId, trendIso]
      ),
      pool.query<{ qty: string; cost: string }>(
        `SELECT COALESCE(SUM(current_stock), 0)::text AS qty,
                COALESCE(SUM(current_stock * cost_price), 0)::text AS cost
         FROM inventory_items WHERE store_id = $1::uuid`,
        [storeId]
      ),
      pool.query<{ code: string; style: string; qty: string }>(
        `SELECT ${CODE_EXPR} AS code, MAX(style) AS style, SUM(quantity)::text AS qty
         FROM sales_order_items
         WHERE store_id = $1::uuid AND created_at >= $2::timestamptz
         GROUP BY 1
         ORDER BY SUM(quantity) DESC
         LIMIT 10`,
        [storeId, sinceIso]
      ),
      pool.query<{ code: string; style: string; product_code: string; qty: string; revenue: string }>(
        `SELECT code, MAX(style) AS style, MAX(product_code) AS product_code,
                SUM(qty)::text AS qty, SUM(revenue)::text AS revenue
         FROM (
           SELECT
             COALESCE(NULLIF(TRIM(soi.product_code), ''), NULLIF(TRIM(ii.product_code), ''), COALESCE(ii.style, soi.style)) AS code,
             COALESCE(ii.style, soi.style) AS style,
             COALESCE(ii.product_code, soi.product_code) AS product_code,
             soi.quantity AS qty,
             soi.line_total::numeric AS revenue
           FROM sales_order_items soi
           INNER JOIN sales_orders o ON o.id = soi.order_id
           LEFT JOIN inventory_items ii ON ii.id = soi.inventory_item_id
           WHERE soi.store_id = $1::uuid AND o.order_kind = 'sale' AND o.created_at >= $2::timestamptz
         ) t
         GROUP BY code
         ORDER BY SUM(revenue) DESC
         LIMIT 50`,
        [storeId, sinceIso]
      ),
      pool.query<{ code: string; style: string; product_code: string; avg_cost: string; stock: string }>(
        `SELECT ${CODE_EXPR} AS code, MAX(style) AS style, MAX(product_code) AS product_code,
                AVG(cost_price)::text AS avg_cost, SUM(current_stock)::text AS stock
         FROM inventory_items
         WHERE store_id = $1::uuid
         GROUP BY 1`,
        [storeId]
      ),
      pool.query<{ style: string; product_code: string; current_stock: string; safe_stock: string }>(
        `SELECT style, product_code, current_stock::text, safe_stock::text
         FROM inventory_items
         WHERE store_id = $1::uuid
           AND safe_stock > 0
           AND current_stock < safe_stock
         ORDER BY (safe_stock - current_stock) DESC
         LIMIT 20`,
        [storeId]
      ),
    ]);

  const memberNew = Number(memberR.rows[0]?.new_c ?? 0);
  const memberTotal = Number(memberR.rows[0]?.total_c ?? 0);
  const salesSum = Number(salesR.rows[0]?.s ?? 0);
  const salesCount = Number(salesR.rows[0]?.c ?? 0);
  const todaySalesSum = Number(todaySalesR.rows[0]?.s ?? 0);
  const todaySalesQty = Number(todayQtyR.rows[0]?.q ?? 0);
  const todayOrderCount = Number(todayOrderR.rows[0]?.c ?? 0);
  const yesterdaySalesSum = Number(yesterdaySalesR.rows[0]?.s ?? 0);
  const yesterdayOrderCount = Number(yesterdayOrderR.rows[0]?.c ?? 0);
  const monthSalesSum = Number(monthSalesR.rows[0]?.s ?? 0);
  const prevMonthSalesSum = Number(prevMonthSalesR.rows[0]?.s ?? 0);
  const invQty = Number(invR.rows[0]?.qty ?? 0);
  const invCost = Math.round(Number(invR.rows[0]?.cost ?? 0) * 100) / 100;

  const topProducts = topR.rows.map((r) => ({
    name: r.style,
    qty: Number(r.qty),
    code: r.code,
  }));

  const revenueByCode = new Map(
    salesByCodeR.rows.map((r) => [r.code, Number(r.revenue)])
  );

  const topProductsHot = topProducts.slice(0, 4).map((p) => ({
    ...p,
    revenue: revenueByCode.get(p.code) ?? 0,
  }));

  const trendMap = new Map(
    trendR.rows.map((r) => {
      const d = r.d instanceof Date ? r.d : new Date(r.d);
      const key = d.toISOString().slice(0, 10);
      return [key, Number(r.s ?? 0)] as const;
    })
  );
  const salesTrend7d: { label: string; amount: number }[] = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(trendStart);
    d.setDate(d.getDate() + i);
    const key = d.toISOString().slice(0, 10);
    salesTrend7d.push({
      label: WEEKDAY[d.getDay()],
      amount: trendMap.get(key) ?? 0,
    });
  }

  const invByCode = new Map(
    invByCodeR.rows.map((r) => [
      r.code,
      {
        style: r.style,
        product_code: r.product_code,
        avg_cost: Number(r.avg_cost),
        stock: Number(r.stock),
      },
    ])
  );

  const byCode: Record<string, { qty: number; revenue: number; style: string; code: string }> = {};
  salesByCodeR.rows.forEach((r) => {
    byCode[r.code] = {
      qty: Number(r.qty),
      revenue: Number(r.revenue),
      style: r.style,
      code: r.product_code || r.code,
    };
  });

  const margins = salesByCodeR.rows.map((r) => {
    const v = byCode[r.code]!;
    const inv = invByCode.get(r.code);
    const avgCost = inv?.avg_cost ?? 0;
    const cogs = v.qty * avgCost;
    const gross = v.revenue - cogs;
    const marginPct = v.revenue > 0 ? (gross / v.revenue) * 100 : 0;
    return {
      itemId: r.code,
      name: `${v.style}（${v.code}）`,
      qtySold: v.qty,
      revenue: v.revenue,
      cogs,
      gross,
      marginPct,
    };
  });

  const turnoverRows = invByCodeR.rows
    .filter((r) => Number(r.stock) > 0)
    .map((r) => {
      const sold = byCode[r.code]?.qty ?? 0;
      const dailyAvg = sold / rangeDays;
      let turnoverDays: number | null = null;
      if (dailyAvg > 0) turnoverDays = Math.round(Number(r.stock) / dailyAvg);
      return {
        itemId: r.code,
        name: `${r.style}（${r.product_code || r.code}）`,
        stock: Number(r.stock),
        sold,
        turnoverDays,
      };
    })
    .sort((a, b) => {
      const av = a.turnoverDays ?? 1e9;
      const bv = b.turnoverDays ?? 1e9;
      return bv - av;
    })
    .slice(0, 50);

  const slowMovers = turnoverRows
    .filter((r) => r.stock > 0 && (r.sold === 0 || (r.turnoverDays != null && r.turnoverDays > 90)))
    .slice(0, 15);

  const lowStockItems = lowStockR.rows.map((r) => ({
    name: r.style,
    code: r.product_code,
    stock: Number(r.current_stock),
    safe: Number(r.safe_stock),
  }));

  const aiText = await resolveStoreAiAdvice(pool, userId, storeId, {
    storeName,
    rangeDays,
    memberNew,
    memberTotal,
    salesSum,
    salesCount,
    todaySalesSum,
    todaySalesQty,
    invQty,
    invCost,
    topProducts,
    lowStockItems,
    slowMovers,
  });

  return {
    memberNew,
    memberTotal,
    salesSum,
    salesCount,
    todaySalesSum,
    todaySalesQty,
    todayOrderCount,
    yesterdaySalesSum,
    yesterdayOrderCount,
    monthSalesSum,
    prevMonthSalesSum,
    invQty,
    invCost,
    topProducts,
    topProductsHot,
    salesTrend7d,
    marginRows: margins,
    turnoverRows,
    lowStockItems,
    aiText,
  };
}
