import type { VoiceIntent } from "./types";

const DATA_TOPIC_LABEL: Record<string, string> = {
  today_sales: "查看今日销售",
  yesterday_sales: "查看昨日销售",
  month_sales: "查看本月销售",
  inventory: "查看库存",
  member: "查看会员概况",
  hot: "查看热销商品",
  low_stock: "查看低库存",
  turnover: "查看库存周转",
  trend: "查看近7日销售趋势",
  summary: "查看经营数据",
};

function qtyLabel(n: number): string {
  return n === 1 ? "一件" : `${n}件`;
}

/** 将解析结果整理为执行前回显文案 */
export function summarizeVoiceIntent(intent: VoiceIntent, asrText?: string): string {
  switch (intent.kind) {
    case "sales_order": {
      const name =
        intent.color && intent.query.startsWith(intent.color)
          ? intent.query
          : [intent.color, intent.query].filter(Boolean).join("") || intent.query;
      const qtyPart = intent.qty > 1 ? `${qtyLabel(intent.qty)}` : "一件";
      const sizePart = intent.size?.trim() ? intent.size : "";
      return sizePart ? `开单搜索${name}${qtyPart}${sizePart}` : `开单搜索${name}${qtyPart}`;
    }
    case "inbound_add": {
      const parts = [`入库${intent.qty}件`, intent.name];
      if (intent.color?.trim()) parts.push(intent.color);
      if (intent.size?.trim()) parts.push(intent.size);
      return parts.join("");
    }
    case "data_query":
      return DATA_TOPIC_LABEL[intent.topic] ?? "查看数据";
    case "navigate":
      if (intent.tab === "sales") return "打开开单";
      if (intent.tab === "inbound") return "打开入库";
      return "打开数据";
    case "unknown":
      return asrText?.trim() ? `未识别指令：${asrText.trim()}` : "未识别到有效指令";
    default:
      return asrText?.trim() || "执行语音指令";
  }
}
