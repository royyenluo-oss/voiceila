"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie, setCurrentStoreCookie } from "@/lib/store-session";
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
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState<string | null>(() => getCurrentStoreCookie());
  const [allStores, setAllStores] = useState(false);
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const [loading, setLoading] = useState(false);
  const [memberNew, setMemberNew] = useState(0);
  const [memberTotal, setMemberTotal] = useState(0);
  const [salesSum, setSalesSum] = useState(0);
  const [salesCount, setSalesCount] = useState(0);
  const [invQty, setInvQty] = useState(0);
  const [invCost, setInvCost] = useState(0);
  const [topProducts, setTopProducts] = useState<{ name: string; qty: number }[]>([]);
  const [storeRank, setStoreRank] = useState<{ name: string; amt: number }[]>([]);
  const [aiText, setAiText] = useState("");
  const [marginRows, setMarginRows] = useState<MarginRow[]>([]);
  const [turnoverRows, setTurnoverRows] = useState<TurnoverRow[]>([]);

  const since = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - Number(range));
    return d.toISOString();
  }, [range]);

  const load = useCallback(async () => {
    setLoading(true);
    const sid = allStores ? null : storeId;

    const { data: storeList } = await supabase.from("stores").select("id,name");
    setStores((storeList as Store[]) ?? []);

    let mNewQ = supabase.from("members").select("id", { count: "exact", head: true }).gte("created_at", since);
    let mTotQ = supabase.from("members").select("id", { count: "exact", head: true });
    if (sid) {
      mNewQ = mNewQ.eq("store_id", sid);
      mTotQ = mTotQ.eq("store_id", sid);
    }
    const [{ count: cNew }, { count: cTot }] = await Promise.all([mNewQ, mTotQ]);
    setMemberNew(cNew ?? 0);
    setMemberTotal(cTot ?? 0);

    let sQ = supabase
      .from("sales_orders")
      .select("total_amount,store_id")
      .eq("order_kind", "sale")
      .gte("created_at", since);
    if (sid) sQ = sQ.eq("store_id", sid);
    const { data: salesRows } = await sQ;
    const sr = (salesRows as { total_amount: number; store_id: string }[]) ?? [];
    setSalesSum(sr.reduce((a, r) => a + Number(r.total_amount), 0));
    setSalesCount(sr.length);

    const rankMap: Record<string, number> = {};
    sr.forEach((r) => {
      rankMap[r.store_id] = (rankMap[r.store_id] ?? 0) + Number(r.total_amount);
    });
    const rankArr = Object.entries(rankMap)
      .map(([id, amt]) => ({
        name: (storeList as Store[])?.find((s) => s.id === id)?.name ?? id.slice(0, 6),
        amt,
      }))
      .sort((a, b) => b.amt - a.amt);
    setStoreRank(rankArr.slice(0, 8));

    let invQ = supabase.from("inventory_items").select("current_stock,cost_price,style,product_code");
    if (sid) invQ = invQ.eq("store_id", sid);
    const { data: invs } = await invQ;
    const invList = (invs as { current_stock: number; cost_price: number; style: string; product_code: string }[]) ?? [];
    const tQty = invList.reduce((a, i) => a + i.current_stock, 0);
    const tCost = invList.reduce((a, i) => a + i.current_stock * Number(i.cost_price), 0);
    setInvQty(tQty);
    setInvCost(Math.round(tCost * 100) / 100);

    let itemsQ = supabase
      .from("sales_order_items")
      .select("style,quantity,store_id")
      .gte("created_at", since);
    if (sid) itemsQ = itemsQ.eq("store_id", sid);
    const { data: itemRows } = await itemsQ;
    const agg: Record<string, number> = {};
    ((itemRows as { style: string; quantity: number }[]) ?? []).forEach((r) => {
      agg[r.style] = (agg[r.style] ?? 0) + r.quantity;
    });
    const top = Object.entries(agg)
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);
    setTopProducts(top);

    const rangeDays = Number(range);
    let ordQ = supabase.from("sales_orders").select("id").eq("order_kind", "sale").gte("created_at", since);
    if (sid) ordQ = ordQ.eq("store_id", sid);
    const { data: ordList } = await ordQ;
    const orderIds = ((ordList as { id: string }[]) ?? []).map((o) => o.id);
    type LineAgg = { inventory_item_id: string | null; quantity: number; line_total: number };
    const saleLines: LineAgg[] = [];
    const BATCH = 400;
    for (let i = 0; i < orderIds.length; i += BATCH) {
      const chunk = orderIds.slice(i, i + BATCH);
      if (!chunk.length) break;
      const { data: lines } = await supabase
        .from("sales_order_items")
        .select("inventory_item_id, quantity, line_total")
        .in("order_id", chunk);
      ((lines as LineAgg[]) ?? []).forEach((l) => saleLines.push(l));
    }
    const byItem: Record<string, { qty: number; revenue: number }> = {};
    saleLines.forEach((l) => {
      if (!l.inventory_item_id) return;
      const k = l.inventory_item_id;
      if (!byItem[k]) byItem[k] = { qty: 0, revenue: 0 };
      byItem[k].qty += l.quantity;
      byItem[k].revenue += Number(l.line_total);
    });

    let invDetailQ = supabase
      .from("inventory_items")
      .select("id,style,product_code,cost_price,current_stock");
    if (sid) invDetailQ = invDetailQ.eq("store_id", sid);
    const { data: invDetail } = await invDetailQ;
    const invDetailList =
      (invDetail as { id: string; style: string; product_code: string; cost_price: number; current_stock: number }[]) ?? [];

    const margins: MarginRow[] = Object.entries(byItem)
      .map(([itemId, v]) => {
        const inv = invDetailList.find((i) => i.id === itemId);
        const name = inv ? `${inv.style}（${inv.product_code}）` : itemId.slice(0, 8);
        const cogs = v.qty * Number(inv?.cost_price ?? 0);
        const gross = v.revenue - cogs;
        const marginPct = v.revenue > 0 ? (gross / v.revenue) * 100 : 0;
        return { itemId, name, qtySold: v.qty, revenue: v.revenue, cogs, gross, marginPct };
      })
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 50);
    setMarginRows(margins);

    const turns: TurnoverRow[] = invDetailList
      .filter((i) => i.current_stock > 0)
      .map((i) => {
        const sold = byItem[i.id]?.qty ?? 0;
        const dailyAvg = sold / rangeDays;
        let turnoverDays: number | null = null;
        if (dailyAvg > 0) turnoverDays = Math.round(i.current_stock / dailyAvg);
        return {
          itemId: i.id,
          name: `${i.style}（${i.product_code}）`,
          stock: i.current_stock,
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

    const sl = (storeList as Store[]) ?? [];
    const storeName = sid ? sl.find((s) => s.id === sid)?.name ?? "本店" : "全部门店";
    const sSum = sr.reduce((a, r) => a + Number(r.total_amount), 0);
    const sCnt = sr.length;
    const nm = cNew ?? 0;
    const mt = cTot ?? 0;
    setAiText(
      `【${storeName}】经营小结（规则生成）：\n` +
        `近${range}天销售额约 ¥${sSum.toFixed(2)}，订单量 ${sCnt}。\n` +
        `会员新增 ${nm}，会员总量 ${mt}。\n` +
        `当前库存总件数约 ${tQty}，库存成本约 ¥${tCost.toFixed(2)}。\n` +
        `补货建议：关注销量 TOP 商品「${top[0]?.name ?? "-"}」保持安全库存。\n` +
        `促销建议：可对滞销 SKU（如库存高周转低）做捆绑折扣。\n` +
        `会员复购：对近${range}天有消费会员推送积分翻倍日，提高复购。`
    );

    setLoading(false);
  }, [allStores, storeId, since, supabase, range]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("stores").select("id,name").order("created_at");
      const list = (data as Store[]) ?? [];
      setStores(list);
      if (!storeId && list[0]) {
        setStoreId(list[0].id);
        setCurrentStoreCookie(list[0].id);
      }
    })();
  }, [supabase, storeId]);

  function exportAll() {
    exportWorkbook(`数据统计_${Date.now()}`, [
      { name: "门店排行", rows: storeRank.map((r, i) => ({ 排名: i + 1, 门店: r.name, 销售额: r.amt })) },
      { name: "商品TOP", rows: topProducts.map((r, i) => ({ 排名: i + 1, 商品: r.name, 销量: r.qty })) },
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
          <label className="flex items-center gap-1 text-sm">
            <input type="checkbox" checked={allStores} onChange={(e) => setAllStores(e.target.checked)} />
            全店汇总
          </label>
          {!allStores ? (
            <select
              value={storeId ?? ""}
              onChange={(e) => {
                setStoreId(e.target.value);
                setCurrentStoreCookie(e.target.value);
              }}
              className="rounded-lg border px-2 py-1 text-sm"
            >
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : null}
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
          <p className="mt-2 text-xs text-gray-500">注销/日活/月活需埋点日志表，已预留 member_activity_logs 可扩展。</p>
        </section>
        <section className="rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800">销售概览</h3>
          <p className="mt-2 text-sm">销售额：¥{salesSum.toFixed(2)}</p>
          <p className="text-sm">订单数：{salesCount}</p>
        </section>
        <section className="rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800">库存概览</h3>
          <p className="mt-2 text-sm">总库存件数：{invQty}</p>
          <p className="text-sm">库存总成本：¥{invCost.toFixed(2)}</p>
        </section>
        <section className="rounded-xl border border-gray-200 p-4">
          <h3 className="font-semibold text-gray-800">门店销售排行</h3>
          {storeRank.map((s) => (
            <Bar key={s.name} label={s.name} value={s.amt} max={maxRank} />
          ))}
        </section>
      </div>

      <section className="rounded-xl border border-gray-200 p-4">
        <h3 className="font-semibold text-gray-800">商品销售 TOP10</h3>
        {topProducts.map((t) => (
          <Bar key={t.name} label={t.name} value={t.qty} max={maxTop} />
        ))}
      </section>

      <section className="rounded-xl border border-gray-200 p-4">
        <h3 className="mb-2 font-semibold text-gray-800">单品毛利分析（按 SKU，成本=周期内销量×当前成本价）</h3>
        <p className="mb-3 text-xs text-gray-500">毛利率 =（销售额 − 估算销售成本）/ 销售额；成本价以当前库存成本近似，仅供参考。</p>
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
        <h3 className="mb-2 font-semibold text-gray-800">库存周转天数（有库存 SKU）</h3>
        <p className="mb-3 text-xs text-gray-500">
          周转天数 ≈ 当前库存 ÷（周期内日均销量）；周期内无销量显示「—」。数值越大表示按当前动销需更长时间卖完。
        </p>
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
