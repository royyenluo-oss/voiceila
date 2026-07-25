/** Voiceila 套餐目录与额度/退款纯函数（与收费草图一致） */

export type BillingPlanId = "free" | "wealth" | "ai_pro";
export type BillingCycle = "month" | "year";
export type UsageMetric = "inbound_photo" | "sales_photo" | "ai_calls" | "manual_sales";

export type BillingPlan = {
  id: BillingPlanId;
  name: string;
  tagline: string;
  priceMonthFen: number;
  priceYearFen: number;
  /** 月额度；null 表示不限（或走 softCap） */
  quotaInboundPhoto: number | null;
  quotaSalesPhoto: number | null;
  quotaAi: number | null;
  /** 软顶：有值时作为硬拦截上限（智盈） */
  softCapPhoto: number | null;
  benefits: string[];
  limitedNotes: string[];
};

export const BILLING_PLANS: BillingPlan[] = [
  {
    id: "free",
    name: "免费版",
    tagline: "先用起来，用完引导升级",
    priceMonthFen: 0,
    priceYearFen: 0,
    quotaInboundPhoto: 20,
    quotaSalesPhoto: 50,
    quotaAi: 20,
    softCapPhoto: null,
    benefits: ["输入/扫码开单不限次", "每月拍照入库 20 次", "每月拍照开单 50 次", "AI 试用 20 次"],
    limitedNotes: ["高峰期可能排队", "不含营销文案打包"],
  },
  {
    id: "wealth",
    name: "财富版",
    tagline: "高频店务，少人多拍",
    priceMonthFen: 1990,
    priceYearFen: 18800,
    quotaInboundPhoto: 150,
    quotaSalesPhoto: 400,
    quotaAi: 50,
    softCapPhoto: null,
    benefits: [
      "包含免费版全部权益",
      "每月拍照入库 150 次",
      "每月拍照开单 400 次",
      "AI 对话 50 次",
      "高峰期优先",
    ],
    limitedNotes: ["视频/跨境能力保持免费版"],
  },
  {
    id: "ai_pro",
    name: "AI智盈版",
    tagline: "识图 + 对话 + 营销打包",
    priceMonthFen: 5900,
    priceYearFen: 59900,
    quotaInboundPhoto: null,
    quotaSalesPhoto: null,
    quotaAi: 500,
    softCapPhoto: 1500,
    benefits: [
      "包含财富版全部权益",
      "拍照入库/开单软顶各 1500 次/月",
      "AI 次数 500 次/月",
      "识图 + 经营问答 + 带货文案",
      "超次可加购（后续开放）",
    ],
    limitedNotes: [],
  },
];

export function getPlan(id: string): BillingPlan {
  return BILLING_PLANS.find((p) => p.id === id) ?? BILLING_PLANS[0]!;
}

export function priceFenFor(planId: BillingPlanId, cycle: BillingCycle): number {
  const p = getPlan(planId);
  return cycle === "year" ? p.priceYearFen : p.priceMonthFen;
}

export function periodYm(d = new Date()): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export type UsageCounters = {
  inbound_photo: number;
  sales_photo: number;
  ai_calls: number;
};

export type QuotaCheckResult =
  | { ok: true }
  | { ok: false; code: "QUOTA_EXCEEDED"; metric: UsageMetric; limit: number; used: number; planId: BillingPlanId };

function limitFor(plan: BillingPlan, metric: UsageMetric): number | null {
  if (metric === "manual_sales") return null;
  if (metric === "inbound_photo") {
    if (plan.softCapPhoto != null) return plan.softCapPhoto;
    return plan.quotaInboundPhoto;
  }
  if (metric === "sales_photo") {
    if (plan.softCapPhoto != null) return plan.softCapPhoto;
    return plan.quotaSalesPhoto;
  }
  if (metric === "ai_calls") return plan.quotaAi;
  return null;
}

export function checkUsageQuota(
  plan: BillingPlan,
  counters: UsageCounters,
  metric: UsageMetric
): QuotaCheckResult {
  const limit = limitFor(plan, metric);
  if (limit == null) return { ok: true };
  const used =
    metric === "inbound_photo"
      ? counters.inbound_photo
      : metric === "sales_photo"
        ? counters.sales_photo
        : metric === "ai_calls"
          ? counters.ai_calls
          : 0;
  if (used >= limit) {
    return { ok: false, code: "QUOTA_EXCEEDED", metric, limit, used, planId: plan.id };
  }
  return { ok: true };
}

/** 按剩余有效时间比例退款（分）；未开始用全额；已过期为 0 */
export function calcProratedRefundFen(input: {
  amountFen: number;
  startsAtMs: number;
  endsAtMs: number;
  nowMs: number;
}): number {
  const { amountFen, startsAtMs, endsAtMs, nowMs } = input;
  if (amountFen <= 0) return 0;
  if (endsAtMs <= startsAtMs) return 0;
  if (nowMs <= startsAtMs) return amountFen;
  if (nowMs >= endsAtMs) return 0;
  const total = endsAtMs - startsAtMs;
  const remain = endsAtMs - nowMs;
  return Math.max(0, Math.min(amountFen, Math.round((amountFen * remain) / total)));
}

export function cycleDurationMs(cycle: BillingCycle): number {
  return cycle === "year" ? 365 * 24 * 3600 * 1000 : 30 * 24 * 3600 * 1000;
}

export function formatFenYuan(fen: number): string {
  return (fen / 100).toFixed(fen % 100 === 0 ? 0 : 2);
}
