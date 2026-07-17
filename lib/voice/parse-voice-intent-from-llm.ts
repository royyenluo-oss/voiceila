import type { VoiceIntent } from "./types";

type LlmVoicePayload = {
  intent?: string;
  query?: string;
  name?: string;
  qty?: number | string;
  color?: string | null;
  size?: string | null;
  tab?: string;
  topic?: string;
};

const DATA_TOPICS = new Set([
  "today_sales",
  "yesterday_sales",
  "month_sales",
  "inventory",
  "member",
  "hot",
  "low_stock",
  "turnover",
  "trend",
  "summary",
]);

function cleanStr(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = String(v).trim();
  if (!s || s === "null" || s === "无" || s === "未提及") return undefined;
  return s;
}

function parseQty(v: unknown): number {
  const n = Number(v);
  if (Number.isFinite(n) && n >= 1) return Math.min(99, Math.floor(n));
  return 1;
}

export function extractJsonObject(raw: string): unknown | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      /* try slice below */
    }
  }
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function voiceIntentFromLlmPayload(payload: LlmVoicePayload, raw: string): VoiceIntent | null {
  const intent = String(payload.intent ?? "").trim().toLowerCase();

  if (intent === "navigate") {
    const tab = payload.tab === "inbound" || payload.tab === "analytics" ? payload.tab : "sales";
    return { kind: "navigate", tab };
  }

  if (intent === "data_query") {
    const topic = DATA_TOPICS.has(String(payload.topic ?? ""))
      ? (payload.topic as Extract<VoiceIntent, { kind: "data_query" }>["topic"])
      : "summary";
    return { kind: "data_query", topic, raw };
  }

  if (intent === "sales_order") {
    const query = cleanStr(payload.query) ?? cleanStr(payload.name);
    if (!query) return null;
    return {
      kind: "sales_order",
      query,
      color: cleanStr(payload.color),
      size: cleanStr(payload.size),
      qty: parseQty(payload.qty),
    };
  }

  if (intent === "inbound_add") {
    const name = cleanStr(payload.name) ?? cleanStr(payload.query);
    if (!name) return null;
    return {
      kind: "inbound_add",
      name,
      color: cleanStr(payload.color),
      size: cleanStr(payload.size),
      qty: parseQty(payload.qty),
    };
  }

  if (intent === "unknown") {
    return { kind: "unknown", raw };
  }

  return null;
}

export function parseVoiceIntentFromLlmText(modelText: string, asrRaw: string): VoiceIntent | null {
  const obj = extractJsonObject(modelText);
  if (!obj || typeof obj !== "object") return null;
  return voiceIntentFromLlmPayload(obj as LlmVoicePayload, asrRaw);
}
