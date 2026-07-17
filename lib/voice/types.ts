export type VoiceIntent =
  | { kind: "navigate"; tab: "sales" | "inbound" | "analytics" }
  | { kind: "sales_order"; query: string; color?: string; size?: string; qty: number }
  | { kind: "inbound_add"; name: string; style?: string; color?: string; size?: string; qty: number }
  | {
      kind: "data_query";
      topic:
        | "today_sales"
        | "yesterday_sales"
        | "month_sales"
        | "inventory"
        | "member"
        | "hot"
        | "low_stock"
        | "turnover"
        | "summary"
        | "trend";
      raw: string;
    }
  | { kind: "unknown"; raw: string };

export type H5VoicePage = "sales" | "inbound" | "analytics";

export type H5VoicePageHandler = {
  page: H5VoicePage;
  execute: (intent: VoiceIntent) => Promise<string>;
};

export const PENDING_VOICE_INTENT_KEY = "voiceila:pending-voice-intent";
