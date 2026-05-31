"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { useCurrentStore } from "@/hooks/useCurrentStore";

type OperationItem = {
  id: string;
  type: string;
  content: string;
  createdAt: string;
};

const quickEntries = [
  { name: "销售开单", href: "/sales" },
  { name: "商品入库", href: "/inbound" },
  { name: "库存管理", href: "/inventory" },
  { name: "会员管理", href: "/members" },
];

function daysUntilNextBirthday(birthday: string | null): number | null {
  if (!birthday) return null;
  const m = Number(birthday.slice(5, 7));
  const d = Number(birthday.slice(8, 10));
  if (!m || !d) return null;
  const now = new Date();
  const y = now.getFullYear();
  let next = new Date(y, m - 1, d);
  const today0 = new Date(y, now.getMonth(), now.getDate());
  if (next < today0) next = new Date(y + 1, m - 1, d);
  return Math.ceil((next.getTime() - today0.getTime()) / 86400000);
}

export default function HomePage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { storeId: currentStoreId, ready: storeReady } = useCurrentStore();
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [stats, setStats] = useState({
    totalStock: 0,
    todayOrderCount: 0,
    todaySalesAmount: 0,
    pendingInboundCount: 0,
    pendingStocktakeCount: 0,
    warningSkuCount: 0,
  });
  const [operations, setOperations] = useState<OperationItem[]>([]);
  const [birthdaySoon, setBirthdaySoon] = useState<{ id: string; label: string; days: number }[]>([]);
  const [dormantMembers, setDormantMembers] = useState<{ id: string; label: string; hint: string; daysSince: number }[]>([]);

  useEffect(() => {
    if (!storeReady || !currentStoreId) {
      return;
    }

    async function loadDashboard() {
      setLoading(true);
      setMessage("");

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStartISO = today.toISOString();

      const applyStoreScope = <T,>(query: T): T => {
        if (currentStoreId && "eq" in (query as object)) {
          return (query as { eq: (column: string, value: string) => T }).eq("store_id", currentStoreId);
        }
        return query;
      };

      const countRows = async (table: string, todayOnly = false) => {
        let query = supabase.from(table).select("*", { count: "exact", head: true });
        query = applyStoreScope(query);
        if (todayOnly) {
          query = query.gte("created_at", todayStartISO);
        }
        const { count, error } = await query;
        if (error) return 0;
        return count ?? 0;
      };

      const countLowStock = async () => {
        let query = supabase
          .from("inventory_items")
          .select("*", { count: "exact", head: true })
          .filter("current_stock", "lt", "safe_stock");
        query = applyStoreScope(query);
        const { count, error } = await query;
        if (error) return 0;
        return count ?? 0;
      };

      const getTodaySalesAmount = async () => {
        let query = supabase
          .from("sales_orders")
          .select("total_amount,created_at,order_kind,lifecycle_status")
          .eq("order_kind", "sale");
        query = applyStoreScope(query);
        query = query.gte("created_at", todayStartISO);
        const { data, error } = await query;
        if (error || !data) return 0;
        const rows = data as { total_amount?: number; lifecycle_status?: string }[];
        return rows
          .filter((row) => row.lifecycle_status !== "voided")
          .reduce((sum, row) => sum + Number(row.total_amount ?? 0), 0);
      };

      const countTodaySaleOrders = async () => {
        let query = supabase
          .from("sales_orders")
          .select("*", { count: "exact", head: true })
          .eq("order_kind", "sale")
          .gte("created_at", todayStartISO);
        query = applyStoreScope(query);
        const { count, error } = await query;
        if (error) return 0;
        return count ?? 0;
      };

      const [
        totalStock,
        todayOrderCount,
        todaySalesAmount,
        pendingInboundCount,
        pendingStocktakeCount,
        warningSkuCount,
      ] = await Promise.all([
        countRows("inventory_items"),
        countTodaySaleOrders(),
        getTodaySalesAmount(),
        countRows("inbound_tasks"),
        countRows("stocktake_tasks"),
        countLowStock(),
      ]);

      setStats({
        totalStock,
        todayOrderCount,
        todaySalesAmount,
        pendingInboundCount,
        pendingStocktakeCount,
        warningSkuCount,
      });

      const { data: mems, error: memErr } = await supabase
        .from("members")
        .select("id,name,member_no,birthday,last_purchase_at,created_at")
        .eq("store_id", currentStoreId)
        .limit(800);
      if (!memErr && mems) {
        const ms = mems as {
          id: string;
          name: string | null;
          member_no: string;
          birthday: string | null;
          last_purchase_at: string | null;
          created_at: string;
        }[];
        const soon: { id: string; label: string; days: number }[] = [];
        ms.forEach((m) => {
          const du = daysUntilNextBirthday(m.birthday);
          if (du !== null && du >= 0 && du <= 7) {
            soon.push({
              id: m.id,
              label: `${m.name ?? m.member_no}（${m.member_no}）`,
              days: du,
            });
          }
        });
        soon.sort((a, b) => a.days - b.days);
        setBirthdaySoon(soon.slice(0, 12));

        const nowMs = Date.now();
        const dormantMs = 90 * 86400000;
        const dormant: { id: string; label: string; hint: string; daysSince: number }[] = [];
        ms.forEach((m) => {
          const last = m.last_purchase_at ? new Date(m.last_purchase_at).getTime() : null;
          const anchor = last ?? new Date(m.created_at).getTime();
          if (nowMs - anchor >= dormantMs) {
            const days = Math.floor((nowMs - anchor) / 86400000);
            dormant.push({
              id: m.id,
              label: `${m.name ?? m.member_no}（${m.member_no}）`,
              hint: m.last_purchase_at ? `已 ${days} 天未消费` : `注册后已满 ${days} 天未消费`,
              daysSince: days,
            });
          }
        });
        dormant.sort((a, b) => b.daysSince - a.daysSince);
        setDormantMembers(dormant.slice(0, 12));
      } else {
        setBirthdaySoon([]);
        setDormantMembers([]);
      }

      const { data: inboundData } = await applyStoreScope(
        supabase
          .from("inbound_items")
          .select("id,style,quantity,created_at")
          .order("created_at", { ascending: false })
          .limit(10)
      );

      const { data: salesData } = await applyStoreScope(
        supabase
          .from("sales_orders")
          .select("id,created_at,total_amount,order_kind")
          .eq("order_kind", "sale")
          .order("created_at", { ascending: false })
          .limit(10)
      );

      const { data: stocktakeData } = await applyStoreScope(
        supabase
          .from("stocktake_records")
          .select("id,created_at,status")
          .order("created_at", { ascending: false })
          .limit(10)
      );

      const merged: OperationItem[] = [
        ...((inboundData ?? []) as Record<string, unknown>[]).map((row) => ({
          id: `inbound-${String(row.id)}`,
          type: "入库",
          content: `${String(row.style ?? "商品")} +${Number(row.quantity ?? 0)}件`,
          createdAt: String(row.created_at),
        })),
        ...((salesData ?? []) as Record<string, unknown>[]).map((row) => ({
          id: `sales-${String(row.id)}`,
          type: "开单",
          content: `销售额 ¥${Number(row.total_amount ?? 0).toFixed(2)}`,
          createdAt: String(row.created_at),
        })),
        ...((stocktakeData ?? []) as Record<string, unknown>[]).map((row) => ({
          id: `stocktake-${String(row.id)}`,
          type: "盘点",
          content: `盘点状态：${String(row.status ?? "已记录")}`,
          createdAt: String(row.created_at),
        })),
      ]
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
        .slice(0, 10);

      setOperations(merged);
      setLoading(false);
    }

    loadDashboard();
  }, [supabase, currentStoreId, storeReady]);

  return (
    <div className="space-y-6">
      <header>
        <h2 className="text-2xl font-bold text-gray-800">首页工作台</h2>
      </header>

      {currentStoreId && (birthdaySoon.length > 0 || dormantMembers.length > 0) ? (
        <section className="grid gap-4 md:grid-cols-2">
          {birthdaySoon.length > 0 ? (
            <div className="rounded-xl border border-pink-100 bg-pink-50/60 p-4">
              <h3 className="font-semibold text-pink-900">会员生日临近（7 天内）</h3>
              <ul className="mt-2 space-y-1 text-sm text-gray-800">
                {birthdaySoon.map((b) => (
                  <li key={b.id}>
                    <Link href="/members" className="text-indigo-700 hover:underline">
                      {b.label}
                    </Link>
                    <span className="text-gray-500"> · {b.days === 0 ? "今天" : `${b.days} 天后`}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {dormantMembers.length > 0 ? (
            <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-4">
              <h3 className="font-semibold text-amber-900">复购提醒（≥90 天未消费）</h3>
              <ul className="mt-2 space-y-1 text-sm text-gray-800">
                {dormantMembers.map((m) => (
                  <li key={m.id}>
                    <Link href="/members" className="text-indigo-700 hover:underline">
                      {m.label}
                    </Link>
                    <span className="text-gray-500"> · {m.hint}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <article className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="text-sm text-gray-500">总库存件数</p>
          <p className="mt-2 text-xl font-semibold text-gray-800">{loading ? "-" : stats.totalStock}</p>
        </article>
        <article className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="text-sm text-gray-500">今日开单数 / 销售额</p>
          <p className="mt-2 text-xl font-semibold text-gray-800">
            {loading ? "-" : `${stats.todayOrderCount} / ¥${stats.todaySalesAmount.toFixed(2)}`}
          </p>
        </article>
        <article className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="text-sm text-gray-500">待入库 / 待盘点</p>
          <p className="mt-2 text-xl font-semibold text-gray-800">
            {loading ? "-" : `${stats.pendingInboundCount} / ${stats.pendingStocktakeCount}`}
          </p>
        </article>
        <article className="rounded-xl border border-gray-100 bg-gray-50 p-4">
          <p className="text-sm text-gray-500">库存预警商品数</p>
          <p className="mt-2 text-xl font-semibold text-gray-800">{loading ? "-" : stats.warningSkuCount}</p>
        </article>
      </section>

      <section>
        <h3 className="mb-3 text-lg font-semibold text-gray-800">快捷入口</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {quickEntries.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-center text-sm font-medium text-indigo-700 transition hover:bg-indigo-100"
            >
              {item.name}
            </Link>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-3 text-lg font-semibold text-gray-800">最近操作</h3>
        {operations.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">
            暂无最近操作记录。
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-gray-200">
            {operations.map((item) => (
              <div key={item.id} className="border-b border-gray-100 px-4 py-3 text-sm last:border-b-0">
                <p className="font-medium text-gray-800">
                  [{item.type}] {item.content}
                </p>
                <p className="text-xs text-gray-500">{new Date(item.createdAt).toLocaleString()}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {message ? <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700">{message}</p> : null}
    </div>
  );
}
