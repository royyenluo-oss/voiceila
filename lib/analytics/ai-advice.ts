import type { Pool } from "pg";
import { invokeLlmWithFailover } from "@/lib/ai/engine-failover";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

const SHANGHAI_TZ = "Asia/Shanghai";

export type AdviceStats = {
  storeName: string;
  rangeDays: number;
  memberNew: number;
  memberTotal: number;
  salesSum: number;
  salesCount: number;
  todaySalesSum: number;
  todaySalesQty: number;
  invQty: number;
  invCost: number;
  topProducts: { name: string; qty: number; code: string }[];
  lowStockItems: { name: string; code: string; stock: number; safe: number }[];
  slowMovers: { name: string; stock: number; sold: number; turnoverDays: number | null }[];
};

type CachedAdvice = {
  advice_text: string;
  generated_at: Date;
  period_date: string;
};

function shanghaiParts(now = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: SHANGHAI_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = get("hour");
  const minute = get("minute");
  const second = get("second");
  const periodDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { periodDate, hour, minute, second, now };
}

function shanghaiEightAmUtc(periodDate: string): Date {
  return new Date(`${periodDate}T08:00:00+08:00`);
}

function shouldRefreshAdvice(cached: CachedAdvice | null, now = new Date()): boolean {
  const { periodDate } = shanghaiParts(now);
  if (!cached) return true;
  if (cached.period_date !== periodDate) return true;
  const eightAm = shanghaiEightAmUtc(periodDate);
  if (now >= eightAm && cached.generated_at < eightAm) return true;
  return false;
}

function buildRuleFallback(stats: AdviceStats): string {
  const top = stats.topProducts[0];
  const slow = stats.slowMovers.slice(0, 3).map((s) => s.name).join("、") || "暂无";
  const low = stats.lowStockItems.slice(0, 3).map((s) => s.name).join("、") || "暂无";
  return (
    `【${stats.storeName || "本店"}】经营小结：\n` +
    `近${stats.rangeDays}天销售额约 ¥${stats.salesSum.toFixed(2)}，订单 ${stats.salesCount} 笔；` +
    `今日销售 ¥${stats.todaySalesSum.toFixed(2)}（${stats.todaySalesQty} 件）。\n` +
    `会员新增 ${stats.memberNew}，总量 ${stats.memberTotal}；库存 ${stats.invQty} 件，成本约 ¥${stats.invCost.toFixed(2)}。\n` +
    `补货：关注「${top?.name ?? "-"}」等热销款；库存不足：${low}。\n` +
    `促销：可对滞销款 ${slow} 做捆绑或会员折扣。`
  );
}

function buildLlmPrompt(stats: AdviceStats): { system: string; user: string } {
  const topList = stats.topProducts
    .slice(0, 5)
    .map((p) => `${p.name}(${p.code}) ${p.qty}件`)
    .join("；");
  const lowList =
    stats.lowStockItems.length > 0
      ? stats.lowStockItems
          .slice(0, 8)
          .map((p) => `${p.name} 现${p.stock}/安全${p.safe}`)
          .join("；")
      : "无";
  const slowList =
    stats.slowMovers.length > 0
      ? stats.slowMovers
          .slice(0, 8)
          .map((p) => {
            const days = p.turnoverDays == null ? "从未售出" : `周转约${p.turnoverDays}天`;
            return `${p.name} 库存${p.stock} 近${stats.rangeDays}天售${p.sold} ${days}`;
          })
          .join("；")
      : "无";

  const system =
    "你是服装零售门店经营顾问。根据真实数据给出简洁、可执行的中文建议（4-6条要点）。" +
    "每次措辞要有变化，结合具体数字与款号，避免空泛套话；不要重复固定模板。";

  const user =
    `门店：${stats.storeName || "本店"}\n` +
    `统计周期：近${stats.rangeDays}天\n` +
    `销售额：¥${stats.salesSum.toFixed(2)}，订单量：${stats.salesCount}\n` +
    `今日销售：¥${stats.todaySalesSum.toFixed(2)}，件数：${stats.todaySalesQty}\n` +
    `会员：新增${stats.memberNew}，总量${stats.memberTotal}\n` +
    `库存：${stats.invQty}件，总成本约¥${stats.invCost.toFixed(2)}\n` +
    `热销TOP：${topList || "暂无"}\n` +
    `库存不足（低于安全库存）：${lowList}\n` +
    `滞销/周转慢：${slowList}\n` +
    `请输出：①整体经营判断 ②补货建议 ③促销清滞建议 ④会员拉新/复购建议。`;

  return { system, user };
}

async function loadCachedAdvice(
  pool: Pool,
  storeId: string,
  rangeDays: number,
  periodDate: string
): Promise<CachedAdvice | null> {
  const r = await pool.query<{ advice_text: string; generated_at: Date; period_date: string }>(
    `SELECT advice_text, generated_at, period_date::text
     FROM store_analytics_advice
     WHERE store_id = $1::uuid AND range_days = $2 AND period_date = $3::date
     LIMIT 1`,
    [storeId, rangeDays, periodDate]
  );
  return r.rows[0] ?? null;
}

async function saveAdvice(
  pool: Pool,
  storeId: string,
  rangeDays: number,
  periodDate: string,
  adviceText: string
): Promise<void> {
  await pool.query(
    `INSERT INTO store_analytics_advice (store_id, range_days, period_date, advice_text, generated_at)
     VALUES ($1::uuid, $2, $3::date, $4, now())
     ON CONFLICT (store_id, range_days, period_date)
     DO UPDATE SET advice_text = EXCLUDED.advice_text, generated_at = now()`,
    [storeId, rangeDays, periodDate, adviceText]
  );
}

export async function resolveStoreAiAdvice(
  pool: Pool,
  userId: string,
  storeId: string,
  stats: AdviceStats
): Promise<string> {
  const { periodDate } = shanghaiParts();
  let cached: CachedAdvice | null = null;
  try {
    cached = await loadCachedAdvice(pool, storeId, stats.rangeDays, periodDate);
  } catch {
    /* 表未迁移时跳过缓存 */
  }

  if (cached && !shouldRefreshAdvice(cached)) {
    return cached.advice_text;
  }

  const merchant = await getMerchantByOwner(pool, userId);
  let adviceText = buildRuleFallback(stats);

  try {
    const prompts = buildLlmPrompt(stats);
    const llmOut = await invokeLlmWithFailover(pool, merchant?.id ?? null, () => prompts, 60_000);
    const trimmed = llmOut.result.trim();
    if (trimmed.length >= 40) adviceText = trimmed;
  } catch {
    /* 使用规则兜底 */
  }

  try {
    await saveAdvice(pool, storeId, stats.rangeDays, periodDate, adviceText);
  } catch {
    /* 忽略缓存写入失败 */
  }

  return adviceText;
}
