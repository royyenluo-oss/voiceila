import type { AnalyticsSummary } from "@/lib/analytics/store-summary";
import type { VoiceIntent } from "./types";

export function formatDataQueryReply(intent: Extract<VoiceIntent, { kind: "data_query" }>, s: AnalyticsSummary): string {
  switch (intent.topic) {
    case "today_sales":
      return `今日销售 ¥${s.todaySalesSum.toFixed(2)}，成交 ${s.todaySalesQty} 件，${s.todayOrderCount} 单。`;
    case "yesterday_sales":
      return `昨日销售 ¥${s.yesterdaySalesSum.toFixed(2)}，成交 ${s.yesterdayOrderCount} 单。`;
    case "month_sales":
      return `本月销售 ¥${s.monthSalesSum.toFixed(2)}，上月 ¥${s.prevMonthSalesSum.toFixed(2)}。`;
    case "inventory":
      return `当前库存 ${s.invQty} 件，库存成本约 ¥${s.invCost.toFixed(2)}。`;
    case "member":
      return `会员总量 ${s.memberTotal} 人，近30天新增 ${s.memberNew} 人。`;
    case "hot": {
      const top = s.topProductsHot[0] ?? s.topProducts[0];
      if (!top) return "暂无热销数据。";
      return `热销第一「${top.name}」售出 ${top.qty} 件。`;
    }
    case "low_stock": {
      const n = s.lowStockItems.length;
      if (n === 0) return "暂无低库存预警。";
      const first = s.lowStockItems[0];
      return `低库存 ${n} 款，例如「${first.name}」仅剩 ${first.stock} 件。`;
    }
    case "turnover": {
      const row = s.turnoverRows[0];
      if (!row) return "暂无周转数据。";
      return `周转示例「${row.name}」${row.turnoverDays != null ? `周转约 ${row.turnoverDays} 天` : "暂无销量"}。`;
    }
    case "trend": {
      const last = s.salesTrend7d[s.salesTrend7d.length - 1];
      if (!last) return "暂无近7日趋势。";
      return `最近一天 ${last.label} 销售 ¥${last.amount.toFixed(2)}。`;
    }
    case "summary":
    default:
      return (
        `今日 ¥${s.todaySalesSum.toFixed(2)}（${s.todaySalesQty}件）；` +
        `近30天 ¥${s.salesSum.toFixed(2)}；库存 ${s.invQty} 件；会员 ${s.memberTotal} 人。`
      );
  }
}

export function voiceIntentTargetPath(intent: VoiceIntent): string | null {
  if (intent.kind === "navigate") {
    if (intent.tab === "sales") return "/dashboard";
    if (intent.tab === "inbound") return "/inbound";
    return "/analytics";
  }
  if (intent.kind === "sales_order") return "/dashboard";
  if (intent.kind === "inbound_add") return "/inbound";
  if (intent.kind === "data_query") return "/analytics";
  return null;
}

export function voiceIntentPage(intent: VoiceIntent): "sales" | "inbound" | "analytics" | null {
  if (intent.kind === "navigate") return intent.tab;
  if (intent.kind === "sales_order") return "sales";
  if (intent.kind === "inbound_add") return "inbound";
  if (intent.kind === "data_query") return "analytics";
  return null;
}
