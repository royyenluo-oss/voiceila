/** AI 助手播报策略：介绍类（首次/会话内一次）与操作类（错误/完成提醒） */

export type AssistantBroadcastCategory =
  | "welcome"
  | "menu"
  | "uiHint"
  | "hover"
  | "actionError"
  | "actionSuccess";

export type AssistantBroadcastLimits = {
  welcome: number;
  menu: number;
  uiHint: number;
  hover: number;
  actionError: number;
  actionSuccess: number;
};

export type AssistantActionMessages = {
  inboundSuccess: string;
  checkoutSuccess: string;
  addProduct: string;
};

export type AssistantBroadcastPolicy = {
  /** 各类播报每日上限；0 表示不限制（操作类错误/完成默认 0） */
  dailyLimits: AssistantBroadcastLimits;
  actionMessages: AssistantActionMessages;
};

export const DEFAULT_BROADCAST_LIMITS: AssistantBroadcastLimits = {
  welcome: 1,
  menu: 8,
  uiHint: 20,
  hover: 3,
  actionError: 0,
  actionSuccess: 0,
};

export const DEFAULT_ACTION_MESSAGES: AssistantActionMessages = {
  inboundSuccess: "入库成功，库存已更新。",
  checkoutSuccess: "开单成功，单号 {orderNo}，已自动扣减库存。",
  addProduct: "已添加 {style} {color} {size} 到购物车。",
};

export const DEFAULT_BROADCAST_POLICY: AssistantBroadcastPolicy = {
  dailyLimits: { ...DEFAULT_BROADCAST_LIMITS },
  actionMessages: { ...DEFAULT_ACTION_MESSAGES },
};

const SESSION_INTRO_KEY = "voiceila_assistant_intro_session";
const DAILY_COUNT_KEY = "voiceila_assistant_daily_counts";

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function readSessionIntroKeys(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = sessionStorage.getItem(SESSION_INTRO_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function writeSessionIntroKeys(keys: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(SESSION_INTRO_KEY, JSON.stringify([...keys]));
  } catch {
    /* ignore */
  }
}

type DailyStore = { date: string; counts: Partial<Record<AssistantBroadcastCategory, number>> };

function readDailyStore(): DailyStore {
  const date = todayKey();
  if (typeof window === "undefined") return { date, counts: {} };
  try {
    const raw = localStorage.getItem(DAILY_COUNT_KEY);
    if (!raw) return { date, counts: {} };
    const parsed = JSON.parse(raw) as DailyStore;
    if (parsed.date !== date) return { date, counts: {} };
    return { date, counts: parsed.counts ?? {} };
  } catch {
    return { date, counts: {} };
  }
}

function writeDailyStore(store: DailyStore): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DAILY_COUNT_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

/** 介绍类：可选 sessionKey — 有则本次登录同键只播一次，并受每日上限 */
export function shouldPlayIntroBroadcast(
  policy: AssistantBroadcastPolicy,
  category: Exclude<AssistantBroadcastCategory, "actionError" | "actionSuccess">,
  sessionKey?: string
): boolean {
  if (sessionKey) {
    const played = readSessionIntroKeys();
    if (played.has(sessionKey)) return false;
  }
  const limit = policy.dailyLimits[category] ?? 0;
  if (limit > 0) {
    const store = readDailyStore();
    const used = store.counts[category] ?? 0;
    if (used >= limit) return false;
  }
  return true;
}

/** 操作类：每次用户操作可播；仅受每日上限（0=不限） */
export function shouldPlayActionBroadcast(
  policy: AssistantBroadcastPolicy,
  category: "actionError" | "actionSuccess"
): boolean {
  const limit = policy.dailyLimits[category] ?? 0;
  if (limit <= 0) return true;
  const store = readDailyStore();
  return (store.counts[category] ?? 0) < limit;
}

export function commitBroadcast(
  category: AssistantBroadcastCategory,
  sessionKey?: string
): void {
  if (sessionKey) {
    const played = readSessionIntroKeys();
    played.add(sessionKey);
    writeSessionIntroKeys(played);
  }
  const store = readDailyStore();
  store.counts[category] = (store.counts[category] ?? 0) + 1;
  writeDailyStore(store);
}

export function fillActionMessage(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ""));
}

export function parseBroadcastPolicy(raw: unknown): AssistantBroadcastPolicy {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_BROADCAST_POLICY, dailyLimits: { ...DEFAULT_BROADCAST_LIMITS }, actionMessages: { ...DEFAULT_ACTION_MESSAGES } };
  const o = raw as Record<string, unknown>;
  const limitsRaw = (o.dailyLimits ?? o.daily_limits) as Record<string, unknown> | undefined;
  const msgRaw = (o.actionMessages ?? o.action_messages) as Record<string, unknown> | undefined;

  const num = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
  };

  return {
    dailyLimits: {
      welcome: num(limitsRaw?.welcome, DEFAULT_BROADCAST_LIMITS.welcome),
      menu: num(limitsRaw?.menu, DEFAULT_BROADCAST_LIMITS.menu),
      uiHint: num(limitsRaw?.uiHint ?? limitsRaw?.ui_hint, DEFAULT_BROADCAST_LIMITS.uiHint),
      hover: num(limitsRaw?.hover, DEFAULT_BROADCAST_LIMITS.hover),
      actionError: num(limitsRaw?.actionError ?? limitsRaw?.action_error, DEFAULT_BROADCAST_LIMITS.actionError),
      actionSuccess: num(limitsRaw?.actionSuccess ?? limitsRaw?.action_success, DEFAULT_BROADCAST_LIMITS.actionSuccess),
    },
    actionMessages: {
      inboundSuccess: String(msgRaw?.inboundSuccess ?? msgRaw?.inbound_success ?? DEFAULT_ACTION_MESSAGES.inboundSuccess),
      checkoutSuccess: String(msgRaw?.checkoutSuccess ?? msgRaw?.checkout_success ?? DEFAULT_ACTION_MESSAGES.checkoutSuccess),
      addProduct: String(msgRaw?.addProduct ?? msgRaw?.add_product ?? DEFAULT_ACTION_MESSAGES.addProduct),
    },
  };
}
