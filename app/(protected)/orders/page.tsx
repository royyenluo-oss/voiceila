"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { getCurrentStoreCookie, setCurrentStoreCookie } from "@/lib/store-session";
import { exportWorkbook } from "@/lib/excel-export";
import { useVoiceilaToast } from "@/components/VoiceilaToast";

type Store = { id: string; name: string };
type OrderRow = {
  id: string;
  order_no: string;
  store_id: string;
  total_amount: number;
  sales_staff: string | null;
  customer_type: string;
  member_id: string | null;
  created_at: string;
  order_kind: string;
  lifecycle_status: string | null;
  paid_cash: number;
  paid_alipay: number;
  paid_wechat: number;
  paid_card: number;
  points_deduct_amount: number;
  coupon_discount: number;
};

type LineRow = {
  id: string;
  style: string;
  product_code: string;
  color: string;
  size: string;
  quantity: number;
  unit_price: number;
  discount_percent: number;
  line_total: number;
  inventory_item_id: string | null;
};

function genOrderNo(prefix: string) {
  return `${prefix}${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
}

function statusBadge(row: OrderRow, refundTotal: number) {
  if (row.order_kind === "refund") return { label: "退款单", cls: "bg-slate-100 text-slate-800" };
  if (row.lifecycle_status === "voided") return { label: "已作废", cls: "bg-gray-200 text-gray-700" };
  if (refundTotal <= 0) return { label: "正常", cls: "bg-green-50 text-green-800" };
  if (refundTotal >= row.total_amount - 0.01) return { label: "已退", cls: "bg-orange-50 text-orange-800" };
  return { label: "部分退货", cls: "bg-amber-50 text-amber-900" };
}

export default function OrdersPage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState<string | null>(() => getCurrentStoreCookie());
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [memberFilter, setMemberFilter] = useState("");
  const [staffFilter, setStaffFilter] = useState("");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [refundMap, setRefundMap] = useState<Record<string, number>>({});
  const [detail, setDetail] = useState<null | { order: OrderRow; lines: LineRow[] }>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refundQty, setRefundQty] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    if (!storeId) return;
    setLoading(true);
    let q = supabase
      .from("sales_orders")
      .select(
        "id,order_no,store_id,total_amount,sales_staff,customer_type,member_id,created_at,order_kind,lifecycle_status,paid_cash,paid_alipay,paid_wechat,paid_card,points_deduct_amount,coupon_discount"
      )
      .eq("store_id", storeId)
      .order("created_at", { ascending: false });
    if (dateFrom) q = q.gte("created_at", new Date(dateFrom).toISOString());
    if (dateTo) {
      const end = new Date(dateTo);
      end.setHours(23, 59, 59, 999);
      q = q.lte("created_at", end.toISOString());
    }
    if (staffFilter.trim()) q = q.ilike("sales_staff", `%${staffFilter.trim()}%`);
    const { data, error } = await q;
    if (error) {
      toast(`加载失败：${error.message}`, "error");
      setLoading(false);
      return;
    }
    let list = (data as OrderRow[]) ?? [];
    if (memberFilter.trim()) {
      const f = `%${memberFilter.trim()}%`;
      const [a, b, c] = await Promise.all([
        supabase.from("members").select("id").eq("store_id", storeId).ilike("phone", f),
        supabase.from("members").select("id").eq("store_id", storeId).ilike("member_no", f),
        supabase.from("members").select("id").eq("store_id", storeId).ilike("name", f),
      ]);
      const ids = new Set<string>();
      [a.data, b.data, c.data].forEach((arr) =>
        (arr as { id: string }[] | null)?.forEach((m) => ids.add(m.id))
      );
      list = list.filter((o) => o.member_id && ids.has(o.member_id));
    }
    setOrders(list);

    const saleIds = list.filter((o) => o.order_kind === "sale").map((o) => o.id);
    const map: Record<string, number> = {};
    if (saleIds.length) {
      const { data: refs } = await supabase
        .from("sales_orders")
        .select("ref_order_id,total_amount")
        .eq("store_id", storeId)
        .eq("order_kind", "refund")
        .in("ref_order_id", saleIds);
      (refs as { ref_order_id: string; total_amount: number }[] | null)?.forEach((r) => {
        map[r.ref_order_id] = (map[r.ref_order_id] ?? 0) + Number(r.total_amount);
      });
    }
    setRefundMap(map);
    setLoading(false);
  }, [storeId, supabase, dateFrom, dateTo, memberFilter, staffFilter, toast]);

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

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  async function openDetail(o: OrderRow) {
    const { data: lines } = await supabase.from("sales_order_items").select("*").eq("order_id", o.id);
    const list = (lines as LineRow[]) ?? [];
    const init: Record<string, number> = {};
    list.forEach((l) => {
      init[l.id] = 0;
    });
    setRefundQty(init);
    setDetail({ order: o, lines: list });
  }

  async function submitRefundFromDetail() {
    if (!detail || detail.order.order_kind !== "sale" || !storeId) return;
    const active = detail.lines.filter((l) => (refundQty[l.id] ?? 0) > 0);
    if (active.length === 0) {
      toast("请填写退货数量", "error");
      return;
    }
    for (const l of active) {
      const rq = refundQty[l.id] ?? 0;
      if (rq > l.quantity || rq < 1 || !Number.isInteger(rq)) {
        toast("退货数量不合法", "error");
        return;
      }
    }
    let refundTotal = 0;
    const itemPayload = active.map((l) => {
      const rq = refundQty[l.id] ?? 0;
      const linePortion =
        Math.round(rq * l.unit_price * (1 - Math.min(100, l.discount_percent) / 100) * 100) / 100;
      refundTotal += linePortion;
      return {
        store_id: storeId,
        order_id: "",
        inventory_item_id: l.inventory_item_id,
        product_code: l.product_code,
        style: l.style,
        color: l.color,
        size: l.size,
        quantity: rq,
        unit_price: l.unit_price,
        discount_percent: l.discount_percent,
        line_total: linePortion,
      };
    });
    const orderNo = genOrderNo("R");
    const { data: orderRow, error: orderErr } = await supabase
      .from("sales_orders")
      .insert({
        store_id: storeId,
        order_no: orderNo,
        customer_type: "walk_in",
        member_id: null,
        sales_mode: "retail",
        sales_staff: detail.order.sales_staff,
        subtotal: refundTotal,
        points_used: 0,
        points_deduct_amount: 0,
        coupon_id: null,
        coupon_discount: 0,
        total_amount: refundTotal,
        paid_cash: refundTotal,
        paid_alipay: 0,
        paid_wechat: 0,
        paid_card: 0,
        order_kind: "refund",
        ref_order_id: detail.order.id,
        lifecycle_status: "active",
        status: "completed",
      })
      .select("id")
      .single();
    if (orderErr || !orderRow) {
      toast(`退货单失败：${orderErr?.message ?? ""}`, "error");
      return;
    }
    const newId = (orderRow as { id: string }).id;
    const { error: itemsErr } = await supabase
      .from("sales_order_items")
      .insert(itemPayload.map((row) => ({ ...row, order_id: newId })));
    if (itemsErr) {
      toast(itemsErr.message, "error");
      return;
    }
    for (const l of active) {
      const rq = refundQty[l.id] ?? 0;
      if (!l.inventory_item_id) continue;
      const { data: inv } = await supabase.from("inventory_items").select("current_stock").eq("id", l.inventory_item_id).single();
      const cur = Number((inv as { current_stock?: number })?.current_stock ?? 0);
      await supabase
        .from("inventory_items")
        .update({ current_stock: cur + rq, updated_at: new Date().toISOString() })
        .eq("id", l.inventory_item_id);
      await supabase.from("stock_adjustments").insert({
        store_id: storeId,
        inventory_item_id: l.inventory_item_id,
        delta_qty: rq,
        reason: `退货 ${orderNo}`,
        adj_type: "manual",
      });
    }
    const prevRefunded = refundMap[detail.order.id] ?? 0;
    const totalRefunded = prevRefunded + refundTotal;
    const origAmt = Number(detail.order.total_amount);
    let life: "partially_refunded" | "fully_refunded" = "partially_refunded";
    if (totalRefunded >= origAmt - 0.02) life = "fully_refunded";
    await supabase.from("sales_orders").update({ lifecycle_status: life }).eq("id", detail.order.id);
    toast(`退货成功，单号 ${orderNo}，已回补库存`, "success");
    setDetail(null);
    void load();
  }

  async function voidOrder(o: OrderRow) {
    if (!confirm("确认作废？将回补库存并标记作废。")) return;
    if (o.order_kind !== "sale") {
      toast("仅销售单可作废", "error");
      return;
    }
    const { data: lines } = await supabase.from("sales_order_items").select("*").eq("order_id", o.id);
    for (const ln of (lines as LineRow[]) ?? []) {
      if (!ln.inventory_item_id) continue;
      const { data: inv } = await supabase.from("inventory_items").select("current_stock").eq("id", ln.inventory_item_id).single();
      const cur = Number((inv as { current_stock?: number })?.current_stock ?? 0);
      await supabase
        .from("inventory_items")
        .update({ current_stock: cur + ln.quantity, updated_at: new Date().toISOString() })
        .eq("id", ln.inventory_item_id);
      await supabase.from("stock_adjustments").insert({
        store_id: o.store_id,
        inventory_item_id: ln.inventory_item_id,
        delta_qty: ln.quantity,
        reason: `订单作废 ${o.order_no}`,
        adj_type: "sale_void",
      });
    }
    const { error } = await supabase.from("sales_orders").update({ lifecycle_status: "voided" }).eq("id", o.id);
    if (error) toast(`作废失败：${error.message}`, "error");
    else {
      toast("订单已作废，库存已回补", "success");
      setDetail(null);
      void load();
    }
  }

  function printReceipt() {
    setPrintOpen(true);
    window.setTimeout(() => {
      window.print();
      setPrintOpen(false);
    }, 300);
  }

  async function exportList() {
    const rows = orders.map((o) => {
      const rt = refundMap[o.id] ?? 0;
      const st = statusBadge(o, rt);
      return {
        单号: o.order_no,
        类型: o.order_kind,
        状态: st.label,
        金额: o.total_amount,
        销售员: o.sales_staff,
        时间: o.created_at,
      };
    });
    exportWorkbook(`历史开单_${Date.now()}`, [{ name: "订单", rows }]);
    toast("已导出", "success");
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <h2 className="text-2xl font-bold text-gray-800">历史开单</h2>
        <select
          value={storeId ?? ""}
          onChange={(e) => {
            setStoreId(e.target.value);
            setCurrentStoreCookie(e.target.value);
          }}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm"
        >
          {stores.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </header>

      <section className="flex flex-col gap-2 rounded-xl border border-gray-200 p-4 md:flex-row md:flex-wrap md:items-end">
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="rounded-lg border px-2 py-2 text-sm" />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="rounded-lg border px-2 py-2 text-sm" />
        <input
          value={memberFilter}
          onChange={(e) => setMemberFilter(e.target.value)}
          placeholder="会员手机/编号/姓名"
          className="rounded-lg border px-3 py-2 text-sm md:w-48"
        />
        <input
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
          placeholder="销售员"
          className="rounded-lg border px-3 py-2 text-sm md:w-36"
        />
        <button type="button" onClick={() => void load()} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">
          筛选
        </button>
        <button type="button" onClick={exportList} className="rounded-lg border px-4 py-2 text-sm">
          导出 Excel
        </button>
      </section>

      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="min-w-[800px] w-full text-left text-sm">
          <thead className="border-b bg-gray-50 text-xs text-gray-600">
            <tr>
              <th className="p-2">单号</th>
              <th className="p-2">类型</th>
              <th className="p-2">状态</th>
              <th className="p-2">金额</th>
              <th className="p-2">销售员</th>
              <th className="p-2">时间</th>
              <th className="p-2">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="p-4 text-center">
                  加载中…
                </td>
              </tr>
            ) : (
              orders.map((o) => {
                const rt = refundMap[o.id] ?? 0;
                const st = statusBadge(o, rt);
                return (
                  <tr key={o.id} className="border-b border-gray-100">
                    <td className="p-2 font-mono text-xs">{o.order_no}</td>
                    <td className="p-2">{o.order_kind === "sale" ? "销售" : "退款"}</td>
                    <td className="p-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs ${st.cls}`}>{st.label}</span>
                    </td>
                    <td className="p-2">¥{Number(o.total_amount).toFixed(2)}</td>
                    <td className="p-2">{o.sales_staff ?? "-"}</td>
                    <td className="p-2 text-xs text-gray-500">{new Date(o.created_at).toLocaleString()}</td>
                    <td className="p-2">
                      <div className="flex flex-wrap gap-1">
                        <button type="button" onClick={() => void openDetail(o)} className="text-xs text-indigo-600">
                          详情
                        </button>
                        {o.order_kind === "sale" && o.lifecycle_status !== "voided" ? (
                          <>
                            <button type="button" onClick={() => void voidOrder(o)} className="text-xs text-red-600">
                              作废
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await openDetail(o);
                                setPrintOpen(true);
                                window.setTimeout(() => window.print(), 200);
                              }}
                              className="text-xs text-gray-700"
                            >
                              打印
                            </button>
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {detail ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl print:shadow-none">
            <div className={printOpen ? "print:block" : ""}>
              <h3 className="text-lg font-semibold">订单 {detail.order.order_no}</h3>
              <p className="text-xs text-gray-500">{new Date(detail.order.created_at).toLocaleString()}</p>
              <p className="mt-2 text-sm">
                支付：现金¥{detail.order.paid_cash} 支付宝¥{detail.order.paid_alipay} 微信¥{detail.order.paid_wechat}{" "}
                银行卡¥{detail.order.paid_card}
              </p>
              <p className="text-sm text-gray-600">
                优惠：积分抵扣¥{detail.order.points_deduct_amount} 券¥{detail.order.coupon_discount}
              </p>
              <p className="text-sm">销售员：{detail.order.sales_staff ?? "-"}</p>
              <ul className="mt-3 space-y-1 border-t pt-2 text-sm">
                {detail.lines.map((l) => (
                  <li key={l.id}>
                    {l.style} {l.color}/{l.size} ×{l.quantity} @¥{l.unit_price} 折{l.discount_percent}% → ¥
                    {l.line_total}
                  </li>
                ))}
              </ul>
              <p className="mt-2 font-semibold">合计：¥{detail.order.total_amount}</p>
              {detail.order.order_kind === "sale" && detail.order.lifecycle_status !== "voided" ? (
                <div className="mt-4 border-t border-dashed border-amber-200 pt-3 print:hidden">
                  <h4 className="text-sm font-semibold text-amber-900">退货退款</h4>
                  <p className="text-xs text-gray-600">按行填写退货数量，提交后自动回补库存并更新原单状态。</p>
                  <ul className="mt-2 space-y-2 text-sm">
                    {detail.lines.map((l) => (
                      <li key={l.id} className="flex flex-wrap items-center gap-2">
                        <span className="flex-1">
                          {l.style}（可退 {l.quantity}）
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={l.quantity}
                          value={refundQty[l.id] ?? 0}
                          onChange={(e) =>
                            setRefundQty((prev) => ({
                              ...prev,
                              [l.id]: parseInt(e.target.value, 10) || 0,
                            }))
                          }
                          className="w-20 rounded border px-1 py-0.5"
                        />
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => void submitRefundFromDetail()}
                    className="mt-3 rounded-lg bg-amber-600 px-3 py-2 text-sm text-white"
                  >
                    提交退货
                  </button>
                </div>
              ) : null}
            </div>
            <div className="mt-4 flex justify-end gap-2 print:hidden">
              <button type="button" onClick={() => setDetail(null)} className="rounded-lg border px-3 py-2 text-sm">
                关闭
              </button>
              <button type="button" onClick={printReceipt} className="rounded-lg bg-gray-800 px-3 py-2 text-sm text-white">
                打印小票
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
