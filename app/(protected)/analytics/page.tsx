"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useCurrentStore } from "@/hooks/useCurrentStore";
import { exportWorkbook } from "@/lib/excel-export";
import { H5PageShell } from "@/components/h5/H5PageShell";
import { H5SubpageHeader } from "@/components/h5/H5SubpageHeader";
import { AnalyticsPageH5 } from "@/components/analytics/h5/AnalyticsPageH5";
import "@/components/analytics/h5/analytics-page-h5.css";
import { MerchantPageHeader } from "@/components/merchant/MerchantPageHeader";
import { MerchantMobilePcHint } from "@/components/merchant/MerchantMobilePcHint";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { useRegisterH5AnalyticsVoice } from "@/hooks/h5-voice/useRegisterH5AnalyticsVoice";
import { useUiHint } from "@/lib/merchant/use-ui-hint";
import { useRouter } from "next/navigation";
import { merchantNavigate } from "@/lib/miniprogram-bridge";

type MarginRow = {
  itemId: string;
  name: string;
  qtySold: number;
  revenue: number;
  cogs: number;
  gross: number;
  marginPct: number;
};

type TurnoverRow = {
  itemId: string;
  name: string;
  stock: number;
  sold: number;
  turnoverDays: number | null;
};

type Summary = {
  memberNew: number;
  memberTotal: number;
  salesSum: number;
  salesCount: number;
  todaySalesSum: number;
  todaySalesQty: number;
  todayOrderCount: number;
  yesterdaySalesSum: number;
  yesterdayOrderCount: number;
  monthSalesSum: number;
  prevMonthSalesSum: number;
  invQty: number;
  invCost: number;
  topProducts: { name: string; qty: number; code: string }[];
  topProductsHot: { name: string; qty: number; code: string; revenue: number }[];
  salesTrend7d: { label: string; amount: number }[];
  marginRows: MarginRow[];
  turnoverRows: TurnoverRow[];
  lowStockItems: { name: string; code: string; stock: number; safe: number }[];
  aiText: string;
};

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  const w = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="mb-2">
      <div className="flex justify-between text-xs text-gray-600">
        <span>{label}</span>
        <span>{value}</span>
      </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
        <div className="h-full rounded-full bg-[#6366f1] transition-all" style={{ width: `${w}%` }} />
      </div>
    </div>
  );
}

function AnalyticsH5WithBack({ summary, loading }: { summary: Summary | null; loading: boolean }) {
  const router = useRouter();
  return (
    <div className="analytics-h5-wrap">
      <H5SubpageHeader title="AI 数据分析" onBack={() => merchantNavigate("/skills", router)} />
      <AnalyticsPageH5 summary={summary} loading={loading} />
    </div>
  );
}

export default function AnalyticsPage() {
  const { toast } = useVoiceilaToast();
  const { storeId, storeName } = useCurrentStore();
  const { hintFocus, hintClick } = useUiHint();
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<Summary | null>(null);

  const load = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    const params = new URLSearchParams({
      storeId,
      range,
      storeName: storeName ?? "",
    });
    const res = await fetch(`/api/analytics/summary?${params}`, { credentials: "include" });
    const data = (await res.json()) as { ok?: boolean; message?: string; summary?: Summary };
    if (!res.ok || !data.ok || !data.summary) {
      toast(`加载失败：${data.message ?? res.statusText}`, "error");
      setLoading(false);
      return;
    }
    setSummary(data.summary);
    setLoading(false);
  }, [storeId, storeName, range, toast]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  useRegisterH5AnalyticsVoice({ storeId });

  const memberNew = summary?.memberNew ?? 0;
  const memberTotal = summary?.memberTotal ?? 0;
  const salesSum = summary?.salesSum ?? 0;
  const salesCount = summary?.salesCount ?? 0;
  const todaySalesSum = summary?.todaySalesSum ?? 0;
  const todaySalesQty = summary?.todaySalesQty ?? 0;
  const invQty = summary?.invQty ?? 0;
  const invCost = summary?.invCost ?? 0;
  const topProducts = summary?.topProducts ?? [];
  const marginRows = summary?.marginRows ?? [];
  const turnoverRows = summary?.turnoverRows ?? [];
  const aiText = summary?.aiText ?? "";
  const storeRank = useMemo(
    () => (storeName ? [{ name: storeName, amt: salesSum }] : []),
    [storeName, salesSum]
  );

  function exportAll() {
    exportWorkbook(`数据统计_${Date.now()}`, [
      { name: "门店排行", rows: storeRank.map((r, i) => ({ 排名: i + 1, 门店: r.name, 销售额: r.amt })) },
      { name: "商品TOP", rows: topProducts.map((r, i) => ({ 排名: i + 1, 款号: r.code, 商品: r.name, 销量: r.qty })) },
      {
        name: "单品毛利",
        rows: marginRows.map((r, i) => ({
          排名: i + 1,
          SKU: r.itemId,
          商品: r.name,
          销售数量: r.qtySold,
          销售额: Math.round(r.revenue * 100) / 100,
          成本按量: Math.round(r.cogs * 100) / 100,
          毛利: Math.round(r.gross * 100) / 100,
          毛利率: `${r.marginPct.toFixed(1)}%`,
        })),
      },
      {
        name: "库存周转天数",
        rows: turnoverRows.map((r, i) => ({
          排名: i + 1,
          SKU: r.itemId,
          商品: r.name,
          当前库存: r.stock,
          周期内销量: r.sold,
          周转天数: r.turnoverDays == null ? "无销量" : r.turnoverDays,
        })),
      },
      {
        name: "汇总",
        rows: [
          { 指标: "会员新增", 值: memberNew },
          { 指标: "会员总量", 值: memberTotal },
          { 指标: "销售额", 值: salesSum },
          { 指标: "订单数", 值: salesCount },
          { 指标: "库存件数", 值: invQty },
          { 指标: "库存成本", 值: invCost },
        ],
      },
    ]);
    toast("已导出统计数据", "success");
  }

  const maxTop = Math.max(...topProducts.map((t) => t.qty), 1);
  const maxRank = Math.max(...storeRank.map((t) => t.amt), 1);

  const body = (
    <div className={loading ? "pointer-events-none opacity-60" : undefined}>
      <div className="merchant-stat-grid">
        <section className="merchant-stat-card">
          <h3>会员概览</h3>
          <p>周期内新增：{memberNew}</p>
          <p>会员总量：{memberTotal}</p>
        </section>
        <section className="merchant-stat-card">
          <h3>销售概览</h3>
          <p className="merchant-stat-card__highlight">
            今日销售额：¥{todaySalesSum.toFixed(2)} · 今日销量：{todaySalesQty} 件
          </p>
          <p>近{range}天销售额：¥{salesSum.toFixed(2)}</p>
          <p>近{range}天订单数：{salesCount}</p>
        </section>
        <section className="merchant-stat-card">
          <h3>库存概览</h3>
          <p>总库存件数：{invQty}</p>
          <p>库存总成本：¥{invCost.toFixed(2)}</p>
        </section>
        <section className="merchant-stat-card">
          <h3>门店销售</h3>
          {storeRank.map((s) => (
            <Bar key={s.name} label={s.name} value={s.amt} max={maxRank} />
          ))}
        </section>
      </div>

      <section className="merchant-card">
        <h3 className="font-semibold text-gray-800">商品销售 TOP10（按款号）</h3>
        {topProducts.map((t) => (
          <Bar key={t.code} label={`${t.name} (${t.code})`} value={t.qty} max={maxTop} />
        ))}
      </section>

      <section className="merchant-card">
        <h3 className="mb-2 font-semibold text-gray-800">单品毛利分析（按款号）</h3>
        <div className="merchant-analytics-table-scroll">
          <table className="merchant-table">
            <thead className="sticky top-0 border-b bg-gray-50 text-gray-600">
              <tr>
                <th className="p-2">商品</th>
                <th className="p-2">销量</th>
                <th className="p-2">销售额</th>
                <th className="p-2">估算成本</th>
                <th className="p-2">毛利</th>
                <th className="p-2">毛利率</th>
              </tr>
            </thead>
            <tbody>
              {marginRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-4 text-center text-gray-500">
                    本周期无销售明细
                  </td>
                </tr>
              ) : (
                marginRows.map((r) => (
                  <tr key={r.itemId} className="border-b border-gray-100">
                    <td className="p-2">{r.name}</td>
                    <td className="p-2">{r.qtySold}</td>
                    <td className="p-2">¥{r.revenue.toFixed(2)}</td>
                    <td className="p-2">¥{r.cogs.toFixed(2)}</td>
                    <td className="p-2">¥{r.gross.toFixed(2)}</td>
                    <td className="p-2">{r.marginPct.toFixed(1)}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="merchant-card">
        <h3 className="mb-2 font-semibold text-gray-800">库存周转天数（按款号）</h3>
        <div className="merchant-analytics-table-scroll">
          <table className="merchant-table">
            <thead className="sticky top-0 border-b bg-gray-50 text-gray-600">
              <tr>
                <th className="p-2">商品</th>
                <th className="p-2">当前库存</th>
                <th className="p-2">周期销量</th>
                <th className="p-2">周转天数</th>
              </tr>
            </thead>
            <tbody>
              {turnoverRows.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-4 text-center text-gray-500">
                    暂无库存数据
                  </td>
                </tr>
              ) : (
                turnoverRows.map((r) => (
                  <tr key={r.itemId} className="border-b border-gray-100">
                    <td className="p-2">{r.name}</td>
                    <td className="p-2">{r.stock}</td>
                    <td className="p-2">{r.sold}</td>
                    <td className="p-2">{r.turnoverDays == null ? "—" : r.turnoverDays}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section
        className="merchant-card merchant-card--accent merchant-analytics-advice"
        onClick={hintClick("analytics.ai-advice")}
        role="presentation"
      >
        <h3 className="font-semibold text-indigo-900">AI 经营总结与建议</h3>
        <div className="merchant-analytics-advice__body">
          {loading ? (
            <p className="merchant-analytics-advice__placeholder">正在分析经营数据并生成建议…</p>
          ) : (
            <pre>{aiText || "暂无建议，请稍后再试。"}</pre>
          )}
        </div>
      </section>
    </div>
  );

  return (
    <H5PageShell hideHeader>
      <div className="merchant-page merchant-analytics-page">
        <div className="md:hidden">
          <AnalyticsH5WithBack summary={summary} loading={loading} />
        </div>
        <div className="hidden md:block">
          <MerchantPageHeader
            title="数据统计"
            subtitle="销售、会员、库存与经营分析"
            actions={
              <>
                <select
                  value={range}
                  onChange={(e) => setRange(e.target.value as "7" | "30" | "90")}
                  onFocus={hintFocus("analytics.range")}
                  className="merchant-select"
                  disabled={loading}
                >
                  <option value="7">近7天</option>
                  <option value="30">近30天</option>
                  <option value="90">近90天</option>
                </select>
                <button type="button" onClick={exportAll} className="merchant-btn-primary" disabled={loading || !summary}>
                  导出 Excel
                </button>
              </>
            }
          />
          <MerchantMobilePcHint feature="数据统计" />
          {body}
        </div>
      </div>
    </H5PageShell>
  );
}
