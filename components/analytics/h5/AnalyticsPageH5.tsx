import type { AnalyticsSummary } from "@/lib/analytics/store-summary";

export type AnalyticsH5Summary = Pick<
  AnalyticsSummary,
  | "todaySalesSum"
  | "todayOrderCount"
  | "yesterdaySalesSum"
  | "yesterdayOrderCount"
  | "invQty"
  | "invCost"
  | "monthSalesSum"
  | "prevMonthSalesSum"
  | "topProductsHot"
  | "salesTrend7d"
  | "turnoverRows"
  | "lowStockItems"
  | "aiText"
>;

function formatMoney(n: number) {
  return `¥${Math.round(n).toLocaleString("zh-CN")}`;
}

function formatPctChange(current: number, previous: number) {
  if (previous <= 0) {
    if (current <= 0) return "—";
    return "+100%";
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct > 0) return `+${pct}%`;
  if (pct < 0) return `${pct}%`;
  return "0%";
}

function formatDelta(current: number, previous: number) {
  const d = current - previous;
  if (d > 0) return `+${d}`;
  if (d < 0) return `${d}`;
  return "0";
}

type Props = {
  summary: AnalyticsH5Summary | null;
  loading: boolean;
};

function RankBadge({ rank }: { rank: number }) {
  return (
    <span className={`analytics-h5__rank ${rank === 1 ? "analytics-h5__rank--first" : ""}`}>{rank}</span>
  );
}

function ListRow({
  rank,
  title,
  meta,
  value,
}: {
  rank: number;
  title: string;
  meta: string;
  value: string;
}) {
  return (
    <div className="analytics-h5__row">
      <RankBadge rank={rank} />
      <div className="analytics-h5__row-body">
        <p className="analytics-h5__row-title">{title}</p>
        <p className="analytics-h5__row-meta">{meta}</p>
      </div>
      <span className="analytics-h5__row-value">{value}</span>
    </div>
  );
}

export function AnalyticsPageH5({ summary, loading }: Props) {
  const trendMax = Math.max(...(summary?.salesTrend7d.map((d) => d.amount) ?? [1]), 1);
  const turnoverTop = (summary?.turnoverRows ?? []).slice(0, 4);
  const lowStock = (summary?.lowStockItems ?? []).slice(0, 4);

  return (
    <div className={`analytics-h5 ${loading ? "analytics-h5--loading" : ""}`}>
      <div className="analytics-h5__stat-grid">
        <article className="analytics-h5__stat-card">
          <p className="analytics-h5__stat-label">今日销售额</p>
          <p className="analytics-h5__stat-value analytics-h5__stat-value--primary">
            {formatMoney(summary?.todaySalesSum ?? 0)}
          </p>
          <p className="analytics-h5__stat-sub">
            {formatPctChange(summary?.todaySalesSum ?? 0, summary?.yesterdaySalesSum ?? 0)} 较昨日
          </p>
        </article>
        <article className="analytics-h5__stat-card">
          <p className="analytics-h5__stat-label">今日订单</p>
          <p className="analytics-h5__stat-value analytics-h5__stat-value--accent">
            {summary?.todayOrderCount ?? 0}
          </p>
          <p className="analytics-h5__stat-sub">
            {formatDelta(summary?.todayOrderCount ?? 0, summary?.yesterdayOrderCount ?? 0)} 较昨日
          </p>
        </article>
        <article className="analytics-h5__stat-card">
          <p className="analytics-h5__stat-label">库存商品</p>
          <p className="analytics-h5__stat-value">{summary?.invQty ?? 0}件</p>
          <p className="analytics-h5__stat-sub">当前在库</p>
        </article>
        <article className="analytics-h5__stat-card">
          <p className="analytics-h5__stat-label">本月营收</p>
          <p className="analytics-h5__stat-value analytics-h5__stat-value--primary">
            {formatMoney(summary?.monthSalesSum ?? 0)}
          </p>
          <p className="analytics-h5__stat-sub">
            {formatPctChange(summary?.monthSalesSum ?? 0, summary?.prevMonthSalesSum ?? 0)} 较上月
          </p>
        </article>
      </div>

      <section className="analytics-h5__section">
        <h2 className="analytics-h5__section-title">近7日销售趋势</h2>
        <div className="analytics-h5__card analytics-h5__chart">
          <div className="analytics-h5__chart-bars">
            {(summary?.salesTrend7d ?? []).map((d, i) => {
              const h = trendMax > 0 ? Math.max(8, Math.round((d.amount / trendMax) * 100)) : 8;
              return (
                <div key={`${d.label}-${i}`} className="analytics-h5__chart-col">
                  <div className="analytics-h5__chart-bar-wrap">
                    <div className="analytics-h5__chart-bar" style={{ height: `${h}%` }} />
                  </div>
                  <span className="analytics-h5__chart-label">{d.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="analytics-h5__section">
        <h2 className="analytics-h5__section-title">热销商品 TOP 4</h2>
        <div className="analytics-h5__card analytics-h5__list">
          {(summary?.topProductsHot ?? []).length === 0 ? (
            <p className="analytics-h5__empty">暂无销售数据</p>
          ) : (
            summary?.topProductsHot.map((p, i) => (
              <ListRow
                key={p.code}
                rank={i + 1}
                title={p.name}
                meta={`已售 ${p.qty} 件`}
                value={formatMoney(p.revenue)}
              />
            ))
          )}
        </div>
      </section>

      <section className="analytics-h5__section">
        <h2 className="analytics-h5__section-title">库存概览</h2>
        <div className="analytics-h5__stat-grid analytics-h5__stat-grid--compact">
          <article className="analytics-h5__stat-card">
            <p className="analytics-h5__stat-label">在库件数</p>
            <p className="analytics-h5__stat-value">{summary?.invQty ?? 0}件</p>
          </article>
          <article className="analytics-h5__stat-card">
            <p className="analytics-h5__stat-label">库存成本</p>
            <p className="analytics-h5__stat-value analytics-h5__stat-value--primary">
              {formatMoney(summary?.invCost ?? 0)}
            </p>
          </article>
        </div>
        {lowStock.length > 0 ? (
          <div className="analytics-h5__card analytics-h5__list">
            {lowStock.map((item, i) => (
              <ListRow
                key={item.code}
                rank={i + 1}
                title={item.name}
                meta={`库存 ${item.stock} / 安全 ${item.safe}`}
                value="偏低"
              />
            ))}
          </div>
        ) : (
          <div className="analytics-h5__card">
            <p className="analytics-h5__empty">暂无低库存预警</p>
          </div>
        )}
      </section>

      <section className="analytics-h5__section">
        <h2 className="analytics-h5__section-title">库存周转</h2>
        <div className="analytics-h5__card analytics-h5__list">
          {turnoverTop.length === 0 ? (
            <p className="analytics-h5__empty">暂无周转数据</p>
          ) : (
            turnoverTop.map((r, i) => (
              <ListRow
                key={r.itemId}
                rank={i + 1}
                title={r.name}
                meta={`在库 ${r.stock} 件 · 周期售 ${r.sold} 件`}
                value={r.turnoverDays == null ? "—" : `${r.turnoverDays}天`}
              />
            ))
          )}
        </div>
      </section>

      <section className="analytics-h5__section analytics-h5__section--last">
        <h2 className="analytics-h5__section-title">AI 经营分析</h2>
        <div className="analytics-h5__card analytics-h5__ai">
          {loading ? (
            <p className="analytics-h5__empty">正在分析经营数据并生成建议…</p>
          ) : (
            <pre className="analytics-h5__ai-text">{summary?.aiText || "暂无建议，请稍后再试。"}</pre>
          )}
        </div>
      </section>
    </div>
  );
}
