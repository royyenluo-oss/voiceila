"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { useCurrentStore } from "@/hooks/useCurrentStore";
import { exportWorkbook } from "@/lib/excel-export";
import { useVoiceilaToast } from "@/components/VoiceilaToast";

type Store = { id: string; name: string };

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

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  const w = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="mb-2">
      <div className="flex justify-between text-xs text-gray-600">
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
        <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${w}%` }} />
      </div>
    </div>
  );
}

export default function AnalyticsPage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const { storeId, storeName } = useCurrentStore();
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const [loading, setLoading] = useState(false);
  const [memberNew, setMemberNew] = useState(0);
  const [memberTotal, setMemberTotal] = useState(0);
  const [salesSum, setSalesSum] = useState(0);
  const [salesCount, setSalesCount] = useState(0);
  const [todaySalesSum, setTodaySalesSum] = useState(0);
  const [todaySalesQty, setTodaySalesQty] = useState(0);
  const [invQty, setInvQty] = useState(0);
  const [invCost, setInvCost] = useState(0);
  const [topProducts, setTopProducts] = useState<{ name: string; qty: number; code: string }[]>([]);
  const [storeRank, setStoreRank] = useState<{ name: string; amt: number }[]>([]);
  const [aiText, setAiText] = useState("");
  const [marginRows, setMarginRows] = useState<MarginRow[]>([]);
  const [turnoverRows, setTurnoverRows] = useState<TurnoverRow[]>([]);

  const since = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - Number(range));
    return d.toISOString();
  }, [range]);

  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.toISOString();
  }, []);

  const load = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    const sid = storeId;
    const BATCH = 400;

    let mNewQ = supabase.from("members").select("id", { count: "exact", head: true }).gte("created_at", since).eq("store_id", sid);
    let mTotQ = supabase.from("members").select("id", { count: "exact", head: true }).eq("store_id", sid);
    const [{ count: cNew }, { count: cTot }] = await Promise.all([mNewQ, mTotQ]);
    setMemberNew(cNew ?? 0);
    setMemberTotal(cTot ?? 0);

    const { data: salesRows } = await supabase
      .from("sales_orders")
      .select("total_amount")
      .eq("order_kind", "sale")
      .eq("store_id", sid)
      .gte("created_at", since);
    const sr = (salesRows as { total_amount: number }[]) ?? [];
    const sSum = sr.reduce((a, r) => a + Number(r.total_amount), 0);
    setSalesSum(sSum);
    setSalesCount(sr.length);
    setStoreRank(storeName ? [{ name: storeName, amt: sSum }] : []);

    const { data: todayOrders } = await supabase
      .from("sales_orders")
      .select("id,total_amount")
      .eq("order_kind", "sale")
      .eq("store_id", sid)
      .gte("created_at", todayStart);
    const todayOrdList = (todayOrders as { id: string; total_amount: number }[]) ?? [];
    setTodaySalesSum(todayOrdList.reduce((a, r) => a + Number(r.total_amount), 0));
    const todayIds = todayOrdList.map((o) => o.id);
    let todayQty = 0;
    for (let i = 0; i < todayIds.length; i += BATCH) {
      const chunk = todayIds.slice(i, i + BATCH);
      if (!chunk.length) break;
      const { data: tLines } = await supabase
        .from("sales_order_items")
        .select("quantity")
        .in("order_id", chunk);
      todayQty += ((tLines as { quantity: number }[]) ?? []).reduce((a, l) => a + l.quantity, 0);
    }
    setTodaySalesQty(todayQty);

    const { data: invs } = await supabase
      .from("inventory_items")
      .select("current_stock,cost_price,style,product_code")
      .eq("store_id", sid);
    const invList = (invs as { current_stock: number; cost_price: number; style: string; product_code: string }[]) ?? [];
    const tQty = invList.reduce((a, i) => a + i.current_stock, 0);
    const tCost = invList.reduce((a, i) => a + i.current_stock * Number(i.cost_price), 0);
    setInvQty(tQty);
    setInvCost(Math.round(tCost * 100) / 100);

    const { data: itemRows } = await supabase
      .from("sales_order_items")
      .select("style,quantity,product_code")
      .eq("store_id", sid)
      .gte("created_at", since);
    const agg: Record<string, { name: string; qty: number; code: string }> = {};
    ((itemRows as { style: string; quantity: number; product_code: string }[]) ?? []).forEach((r) => {
      const code = (r.product_code || "").trim() || r.style;
      if (!agg[code]) agg[code] = { name: r.style, qty: 0, code: r.product_code || code };
      agg[code].qty += r.quantity;
    });
    const top = Object.values(agg)
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);
    setTopProducts(top);

    const rangeDays = Number(range);
    const { data: ordList } = await supabase
      .from("sales_orders")
      .select("id")
      .eq("order_kind", "sale")
      .eq("store_id", sid)
      .gte("created_at", since);
    const orderIds = ((ordList as { id: string }[]) ?? []).map((o) => o.id);
    type LineAgg = { inventory_item_id: string | null; quantity: number; line_total: number; product_code?: string };
    const saleLines: LineAgg[] = [];
    for (let i = 0; i < orderIds.length; i += BATCH) {
      const chunk = orderIds.slice(i, i + BATCH);
      if (!chunk.length) break;
      const { data: lines } = await supabase
        .from("sales_order_items")
        .select("inventory_item_id, quantity, line_total, product_code")
        .in("order_id", chunk);
      ((lines as LineAgg[]) ?? []).forEach((l) => saleLines.push(l));
    }

    const { data: invDetail } = await supabase
      .from("inventory_items")
      .select("id,style,product_code,cost_price,current_stock")
      .eq("store_id", sid);
    const invDetailList =
      (invDetail as { id: string; style: string; product_code: string; cost_price: number; current_stock: number }[]) ?? [];

    const byCode: Record<string, { qty: number; revenue: number; style: string; code: string }> = {};
    saleLines.forEach((l) => {
      const inv = l.inventory_item_id ? invDetailList.find((i) => i.id === l.inventory_item_id) : undefined;
      const code = (l.product_code || inv?.product_code || "").trim() || inv?.style || "unknown";
      if (!byCode[code]) {
        byCode[code] = { qty: 0, revenue: 0, style: inv?.style ?? code, code: inv?.product_code ?? code };
      }
      byCode[code].qty += l.quantity;
      byCode[code].revenue += Number(l.line_total);
    });

    const codeCostMap = new Map<string, number>();
    invDetailList.forEach((i) => {
      const code = (i.product_code || "").trim() || i.style;
      const prev = codeCostMap.get(code) ?? 0;
      codeCostMap.set(code, prev + Number(i.cost_price));
    });
    const codeCostAvg = (code: string) => {
      const items = invDetailList.filter((i) => ((i.product_code || "").trim() || i.style) === code);
      if (!items.length) return codeCostMap.get(code) ?? 0;
      return items.reduce((s, i) => s + Number(i.cost_price), 0) / items.length;
    };

    const margins: MarginRow[] = Object.entries(byCode)
      .map(([code, v]) => {
        const cogs = v.qty * codeCostAvg(code);
        const gross = v.revenue - cogs;
        const marginPct = v.revenue > 0 ? (gross / v.revenue) * 100 : 0;
        return {
          itemId: code,
          name: `${v.style}（${v.code}）`,
          qtySold: v.qty,
          revenue: v.revenue,
          cogs,
          gross,
          marginPct,
        };
      })
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 50);
    setMarginRows(margins);

    const stockByCode: Record<string, { stock: number; style: string; code: string }> = {};
    invDetailList.forEach((i) => {
      const code = (i.product_code || "").trim() || i.style;
      if (!stockByCode[code]) stockByCode[code] = { stock: 0, style: i.style, code: i.product_code || code };
      stockByCode[code].stock += i.current_stock;
    });

    const turns: TurnoverRow[] = Object.entries(stockByCode)
      .filter(([, v]) => v.stock > 0)
      .map(([code, v]) => {
        const sold = byCode[code]?.qty ?? 0;
        const dailyAvg = sold / rangeDays;
        let turnoverDays: number | null = null;
        if (dailyAvg > 0) turnoverDays = Math.round(v.stock / dailyAvg);
        return {
          itemId: code,
          name: `${v.style}（${v.code}）`,
          stock: v.stock,
          sold,
          turnoverDays,
        };
      })
      .sort((a, b) => {
        const av = a.turnoverDays ?? 1e9;
        const bv = b.turnoverDays ?? 1e9;
        return bv - av;
      })
      .slice(0, 50);
    setTurnoverRows(turns);

    const nm = cNew ?? 0;
    const mt = cTot ?? 0;
    setAiText(
      `【${storeName || "本店"}】经营小结（规则生成）：\n` +
        `近${range}天销售额约 ¥${sSum.toFixed(2)}，订单量 ${sr.length}。\n` +
        `会员新增 ${nm}，会员总量 ${mt}。\n` +
        `当前库存总件数约 ${tQty}，库存成本约 ¥${tCost.toFixed(2)}。\n` +
        `补货建议：关注销量 TOP 商品「${top[0]?.name ?? "-"}」保持安全库存。\n` +
        `促销建议：可对滞销款号（库存高周转低）做捆绑折扣。\n` +
        `会员复购：对近${range}天有消费会员推送积分翻倍日，提高复购。`
    );

    setLoading(false);
  }, [storeId, storeName, since, todayStart, supabase, range]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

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

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <h2 className="text-2xl font-bold text-gray-800">数据统计</h2>
        <div className="flex flex-wrap gap-2">
          <select value={range} onChange={(e) => setRange(e.target.value as "7" | "30" | "90")} className="rounded-lg border px-2 py-1 text-sm">
            <option value="7">近7天</option>
            <option value="30">近30天</option>
            <option value="90">近90天</option>
          </select>
          <button type="button" onClick={exportAll} className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm text-white">
            导出 Excel
          </button>
        </div>
      </header>

      {loading ? <p className="text-sm text-gray-500">加载中…</p> : null}

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800">会员概览</h3>
          <p className="mt-2 text-sm">周期内新增：{memberNew}</p>
          <p className="text-sm">会员总量：{memberTotal}</p>
        </section>
        <section className="rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800">销售概览</h3>
          <p className="mt-2 text-sm font-medium text-indigo-700">
            今日销售额：¥{todaySalesSum.toFixed(2)} · 今日销量：{todaySalesQty} 件
          </p>
          <p className="mt-1 text-sm">近{range}天销售额：¥{salesSum.toFixed(2)}</p>
          <p className="text-sm">近{range}天订单数：{salesCount}</p>
        </section>
        <section className="rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800">库存概览</h3>
          <p className="mt-2 text-sm">总库存件数：{invQty}</p>
          <p className="text-sm">库存总成本：¥{invCost.toFixed(2)}</p>
        </section>
        <section className="rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800">门店销售</h3>
          {storeRank.map((s) => (
            <Bar key={s.name} label={s.name} value={s.amt} max={maxRank} />
          ))}
        </section>
      </div>

      <section className="rounded-xl border border-gray-200 p-4">
        <h3 className="font-semibold text-gray-800">商品销售 TOP10（按款号）</h3>
        {topProducts.map((t) => (
          <Bar key={t.code} label={`${t.name} (${t.code})`} value={t.qty} max={maxTop} />
        ))}
      </section>

      <section className="rounded-xl border border-gray-200 p-4">
        <h3 className="mb-2 font-semibold text-gray-800">单品毛利分析（按款号）</h3>
        <div className="max-h-72 overflow-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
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

      <section className="rounded-xl border border-gray-200 p-4">
        <h3 className="mb-2 font-semibold text-gray-800">库存周转天数（按款号）</h3>
        <div className="max-h-72 overflow-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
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

      <section className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4">
        <h3 className="font-semibold text-indigo-900">AI 经营总结与建议</h3>
        <pre className="mt-2 whitespace-pre-wrap text-sm text-gray-800">{aiText}</pre>
      </section>
    </div>
  );
}
