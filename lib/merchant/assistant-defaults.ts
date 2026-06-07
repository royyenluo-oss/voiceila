import {
  DEFAULT_BROADCAST_POLICY,
  parseBroadcastPolicy,
  type AssistantBroadcastPolicy,
} from "./assistant-broadcast";

/** AI 助手话术与行为默认值（可被 TTS 服务商 extra_config.assistant_scripts 覆盖） */

export type AssistantScriptsConfig = {
  welcomeMessage: string;
  welcomeDelayMs: number;
  tipIntervalMs: number;
  chatGreeting: string;
  /** 每行一条；支持占位符见 fillAssistantTemplate */
  businessTipTemplates: string[];
  hoverGreetings: string[];
  /** 悬停后点击 — 详细用法（留空用内置） */
  menuGuides: Record<string, string>;
  /** 直接点击 — 简要用途（留空用内置） */
  menuBriefs: Record<string, string>;
  /** 页面控件 hintKey → 点击/聚焦时播报（留空用内置 ui-hints.ts） */
  uiHints: Record<string, string>;
  quickActionHints: Record<string, string>;
  behaviorNote: string;
  /** 播报频次与操作提醒话术 */
  broadcastPolicy: AssistantBroadcastPolicy;
};

export const DEFAULT_ASSISTANT_SCRIPTS: AssistantScriptsConfig = {
  welcomeMessage: "你好！我是 Voiceila AI 助手，点击我可以对话；需要功能介绍请点左侧菜单。",
  welcomeDelayMs: 1500,
  tipIntervalMs: 0,
  chatGreeting: "你好！我是 Voiceila AI 助手，有什么能帮到你？可以点下方快捷问题，或直接输入。",
  businessTipTemplates: [
    "今日销售 {todaySales} 元，成交 {todayQty} 件。需要开单请点「销售开单」。",
    "近30天销售 {salesSum} 元，共 {salesCount} 笔订单，可在「数据统计」查看趋势。",
    "会员总量 {memberTotal} 人，近期新增 {memberNew} 人，记得在「会员管理」维护档案。",
    "当前库存约 {invQty} 件，库存不足 SKU {lowStockCount} 个，请到「库存管理」补货或促销。",
    "热销款「{topProduct}」卖得不错，注意保持安全库存。",
  ],
  hoverGreetings: [
    "需要帮忙吗？点我可以聊天，问我今日销售、库存或会员情况。",
    "我是 Voiceila 小助手，把鼠标移到菜单上再点击，我会告诉您怎么用。",
    "语音开关在左上角，打开后我会朗读提示。",
    "试试问我：今天卖了多少？库存够不够？",
  ],
  menuGuides: {},
  menuBriefs: {},
  uiHints: {},
  quickActionHints: {
    今日销售: "点击查询今日销售额与件数，我会根据当前门店数据回答。",
    库存状态: "点击了解当前库存总量与缺货情况。",
    会员概况: "点击了解会员总数与近期新增。",
    数据统计: "点击获取近30天经营数据摘要。",
  },
  behaviorNote:
    "行为说明：进入商户端 {welcomeDelayMs}ms 后播报欢迎语（本次登录仅一次）；菜单/页面按钮介绍同键本次登录不重复；" +
    "入库报错、完成入库、开单成功、添加商品等操作类提醒不受会话限制；各类播报可在下方配置每日上限（0=不限）。",
  broadcastPolicy: { ...DEFAULT_BROADCAST_POLICY },
};

export type AssistantDataSnapshot = {
  todaySalesSum: number;
  todaySalesQty: number;
  salesSum: number;
  salesCount: number;
  memberTotal: number;
  memberNew: number;
  invQty: number;
  invCost: number;
  lowStockCount: number;
  topProduct: string;
  topProductQty: number;
};

export function fillAssistantTemplate(template: string, data: Partial<AssistantDataSnapshot>): string {
  const map: Record<string, string | number> = {
    todaySales: (data.todaySalesSum ?? 0).toFixed(2),
    todayQty: data.todaySalesQty ?? 0,
    salesSum: (data.salesSum ?? 0).toFixed(2),
    salesCount: data.salesCount ?? 0,
    memberTotal: data.memberTotal ?? 0,
    memberNew: data.memberNew ?? 0,
    invQty: data.invQty ?? 0,
    invCost: (data.invCost ?? 0).toFixed(2),
    lowStockCount: data.lowStockCount ?? 0,
    topProduct: data.topProduct ?? "—",
    topProductQty: data.topProductQty ?? 0,
  };
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(map[key] ?? "—"));
}

export function parseAssistantScripts(raw: unknown): AssistantScriptsConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_ASSISTANT_SCRIPTS };
  const o = raw as Record<string, unknown>;
  const tips = o.businessTipTemplates ?? o.businessTips;
  return {
    welcomeMessage: String(o.welcomeMessage ?? DEFAULT_ASSISTANT_SCRIPTS.welcomeMessage),
    welcomeDelayMs: Number(o.welcomeDelayMs ?? DEFAULT_ASSISTANT_SCRIPTS.welcomeDelayMs) || 1500,
    tipIntervalMs: Number(o.tipIntervalMs ?? DEFAULT_ASSISTANT_SCRIPTS.tipIntervalMs) || 14000,
    chatGreeting: String(o.chatGreeting ?? DEFAULT_ASSISTANT_SCRIPTS.chatGreeting),
    businessTipTemplates: Array.isArray(tips)
      ? tips.map(String).filter(Boolean)
      : [...DEFAULT_ASSISTANT_SCRIPTS.businessTipTemplates],
    hoverGreetings: Array.isArray(o.hoverGreetings)
      ? o.hoverGreetings.map(String).filter(Boolean)
      : [...DEFAULT_ASSISTANT_SCRIPTS.hoverGreetings],
    menuGuides: (o.menuGuides as Record<string, string>) ?? {},
    menuBriefs: (o.menuBriefs as Record<string, string>) ?? {},
    uiHints: (o.uiHints as Record<string, string>) ?? {},
    quickActionHints: {
      ...DEFAULT_ASSISTANT_SCRIPTS.quickActionHints,
      ...((o.quickActionHints as Record<string, string>) ?? {}),
    },
    behaviorNote: String(o.behaviorNote ?? DEFAULT_ASSISTANT_SCRIPTS.behaviorNote),
    broadcastPolicy: parseBroadcastPolicy(o.broadcastPolicy ?? o.broadcast_policy),
  };
}
