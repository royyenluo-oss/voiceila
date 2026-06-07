import type { Pool } from "pg";
import { fetchStoreAnalyticsSummary } from "@/lib/analytics/store-summary";
import type { AssistantDataSnapshot } from "./assistant-defaults";

export async function fetchAssistantDataSnapshot(
  pool: Pool,
  userId: string,
  storeId: string
): Promise<AssistantDataSnapshot> {
  const summary = await fetchStoreAnalyticsSummary(pool, userId, storeId, 30, "");

  const lowR = await pool.query<{ c: string }>(
    `SELECT COUNT(DISTINCT product_code)::text AS c
     FROM inventory_items
     WHERE store_id = $1::uuid AND safe_stock > 0 AND current_stock < safe_stock`,
    [storeId]
  );

  const top = summary.topProducts[0];

  return {
    todaySalesSum: summary.todaySalesSum,
    todaySalesQty: summary.todaySalesQty,
    salesSum: summary.salesSum,
    salesCount: summary.salesCount,
    memberTotal: summary.memberTotal,
    memberNew: summary.memberNew,
    invQty: summary.invQty,
    invCost: summary.invCost,
    lowStockCount: Number(lowR.rows[0]?.c ?? 0),
    topProduct: top?.name ?? "—",
    topProductQty: top?.qty ?? 0,
  };
}

export function buildDataReplyFromMessage(
  message: string,
  quickAction: string,
  data: AssistantDataSnapshot
): string | null {
  const q = `${quickAction} ${message}`.toLowerCase();

  if (quickAction === "今日销售" || (/今日|今天/.test(q) && /销售|卖|营业额|业绩/.test(q))) {
    return `今日销售 ¥${data.todaySalesSum.toFixed(2)}，成交 ${data.todaySalesQty} 件。可在「数据统计」查看明细。`;
  }
  if (quickAction === "库存状态" || /库存|备货|缺货|滞销/.test(q)) {
    return `当前库存约 ${data.invQty} 件，库存成本约 ¥${data.invCost.toFixed(2)}；低于安全库存的 SKU 有 ${data.lowStockCount} 个，请到「库存管理」处理。`;
  }
  if (quickAction === "会员概况" || /会员|客户/.test(q)) {
    return `会员总量 ${data.memberTotal} 人，近30天新增 ${data.memberNew} 人。可在「会员管理」维护积分与储值。`;
  }
  if (quickAction === "数据统计" || /统计|分析|报表|数据/.test(q)) {
    return (
      `近30天销售 ¥${data.salesSum.toFixed(2)}，订单 ${data.salesCount} 笔；` +
      `会员 ${data.memberTotal} 人；库存 ${data.invQty} 件。打开「数据统计」可看毛利与周转。`
    );
  }
  if (/热销|top|最好卖/.test(q)) {
    return `近30天热销款「${data.topProduct}」售出 ${data.topProductQty} 件，注意补货。`;
  }
  return null;
}
