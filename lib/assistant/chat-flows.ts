export type AssistantShortcutId =
  | "sales"
  | "inbound_photo"
  | "inbound_purchase"
  | "inbound_excel"
  | "slow_movers"
  | "stock";

export type AssistantShortcut = {
  id: AssistantShortcutId;
  label: string;
  /** 点快捷后填入输入框的基础文案 */
  prompt: string;
};

export const ASSISTANT_SHORTCUTS: AssistantShortcut[] = [
  { id: "sales", label: "开单", prompt: "帮我开个单子" },
  { id: "inbound_photo", label: "拍照入库", prompt: "帮我拍照入库" },
  { id: "inbound_purchase", label: "拍采购单", prompt: "帮我拍采购单入库" },
  { id: "inbound_excel", label: "上传Excel快速入库", prompt: "帮我用 Excel 快速入库" },
  { id: "slow_movers", label: "看下滞销款", prompt: "帮我看看哪些是滞销款" },
  { id: "stock", label: "看库存", prompt: "帮我看一下库存" },
];

export type ChatRole = "user" | "assistant";

export type ChatChoice = {
  id: string;
  label: string;
};

export type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  /** 可选操作：跳转业务页 */
  action?: { label: string; href: string };
  /** 多规格时点选 */
  choices?: ChatChoice[];
};

export type SalesCandidateSnapshot = {
  id: string;
  product_code: string;
  style: string;
  color: string;
  size: string;
  current_stock: number;
  sale_price: number;
};

export type ChatSessionState = {
  pendingIntent: AssistantShortcutId | null;
  messages: ChatMessage[];
  /** 开单多规格候选，供补全话术收窄 */
  salesCandidates?: SalesCandidateSnapshot[];
  salesQty?: number;
};

export function initialChatState(): ChatSessionState {
  return {
    pendingIntent: null,
    messages: [
      {
        id: "welcome",
        role: "assistant",
        text: "我是 Voiceila 店务助手。可以点下方快捷功能，或直接打字/语音告诉我：开单、入库、查库存、看滞销。",
      },
    ],
    salesCandidates: undefined,
    salesQty: undefined,
  };
}

function detectIntent(text: string): AssistantShortcutId | null {
  const t = text.trim();
  if (!t) return null;
  if (/开单|开个单|下单|卖货/.test(t)) return "sales";
  if (/拍照入库|拍吊牌|识图入库/.test(t)) return "inbound_photo";
  if (/采购单/.test(t)) return "inbound_purchase";
  if (/excel|表格.*入库|导入.*入库/i.test(t)) return "inbound_excel";
  if (/滞销/.test(t)) return "slow_movers";
  if (/库存|有多少货|还剩/.test(t)) return "stock";
  return null;
}

function askFollowUp(intent: AssistantShortcutId): ChatMessage {
  const map: Record<AssistantShortcutId, { text: string; action?: ChatMessage["action"] }> = {
    sales: {
      text: "好的，我来帮你开单。请告诉我要开什么货——可以说款名、货号或条码，例如「套装」或「货号 AI009」。直接打字或语音发给我。",
    },
    inbound_photo: {
      text: "好的，拍照入库。请打开摄像头对准吊牌拍摄，识别后可核对再入库。",
      action: { label: "去拍照入库", href: "/inbound?mode=camera" },
    },
    inbound_purchase: {
      text: "好的，拍采购单入库。请拍摄采购单据，我会帮你识别明细。",
      action: { label: "去拍采购单", href: "/inbound?mode=camera" },
    },
    inbound_excel: {
      text: "好的，Excel 快速入库。请选择表格文件上传。",
      action: { label: "去上传 Excel", href: "/inbound?mode=excel" },
    },
    slow_movers: {
      text: "好的，我帮你看滞销款。可到技能里的「AI 数据分析」查看周转与滞销，或先打开数据页。",
      action: { label: "查看滞销分析", href: "/analytics" },
    },
    stock: {
      text: "好的，查库存。请告诉我款名或货号；也可以先打开库存页浏览。",
      action: { label: "打开库存", href: "/inventory" },
    },
  };
  const m = map[intent];
  return {
    id: `ask-${intent}-${Date.now()}`,
    role: "assistant",
    text: m.text,
    action: m.action,
  };
}

function replyAfterDetail(intent: AssistantShortcutId, detail: string): ChatMessage {
  const d = detail.trim() || "该商品";
  if (intent === "sales") {
    // 开单明细由 UI 调库存搜索后直开/追问；此处仅占位，正常路径不会用到
    return {
      id: `go-sales-${Date.now()}`,
      role: "assistant",
      text: `收到「${d}」，正在匹配库存…`,
    };
  }
  if (intent === "stock") {
    return {
      id: `go-stock-${Date.now()}`,
      role: "assistant",
      text: `好的，帮你查「${d}」的库存。`,
      action: { label: "去库存查看", href: `/inventory?q=${encodeURIComponent(d)}` },
    };
  }
  return askFollowUp(intent);
}

export type ReduceResult = {
  state: ChatSessionState;
  /** UI 需异步查库存并开单 */
  resolveSalesQuery?: string;
};

/** 用户发送一条消息后的会话推进 */
export function reduceChatOnUserMessage(state: ChatSessionState, userText: string): ReduceResult {
  const text = userText.trim();
  if (!text) return { state };

  const userMsg: ChatMessage = {
    id: `u-${Date.now()}`,
    role: "user",
    text,
  };

  if (state.pendingIntent === "sales") {
    return {
      state: {
        pendingIntent: "sales",
        messages: [
          ...state.messages,
          userMsg,
          {
            id: `search-${Date.now()}`,
            role: "assistant",
            text: "收到，正在库存里帮你匹配…",
          },
        ],
        salesCandidates: state.salesCandidates,
      },
      resolveSalesQuery: text,
    };
  }

  if (state.pendingIntent === "stock") {
    const reply = replyAfterDetail("stock", text);
    return {
      state: {
        pendingIntent: null,
        messages: [...state.messages, userMsg, reply],
      },
    };
  }

  const intent = detectIntent(text);
  if (intent) {
    const ask = askFollowUp(intent);
    const needsDetail = intent === "sales" || intent === "stock";
    return {
      state: {
        pendingIntent: needsDetail ? intent : null,
        messages: [...state.messages, userMsg, ask],
      },
    };
  }

  // 无明确意图时，也尝试当开单商品描述（含数量）交给搜索
  if (/件|个|条|双|套|\d/.test(text) && text.length >= 2) {
    return {
      state: {
        pendingIntent: "sales",
        messages: [
          ...state.messages,
          userMsg,
          {
            id: `search-${Date.now()}`,
            role: "assistant",
            text: "收到，正在按你说的商品匹配库存…",
          },
        ],
      },
      resolveSalesQuery: text,
    };
  }

  return {
    state: {
      ...state,
      messages: [
        ...state.messages,
        userMsg,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: "我可以帮你：开单、拍照入库、拍采购单、Excel 入库、看滞销、查库存。点上方快捷，或换一种说法再试。",
        },
      ],
    },
  };
}

/** 点快捷：只填文案，不立即发送（由 UI 负责）；若已发送则走 reduce */
export function promptForShortcut(id: AssistantShortcutId): string {
  return ASSISTANT_SHORTCUTS.find((s) => s.id === id)?.prompt ?? "";
}
