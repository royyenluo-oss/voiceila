"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { useCurrentStore } from "@/hooks/useCurrentStore";
import { groupOrderLinesByProductCode } from "@/lib/product-code-aggregate";
import { exportExcelClient } from "@/lib/merchant/export-excel-client";
import { buildOrderDetailReceiptText, copyTextToClipboard } from "@/lib/sales/receipt-text";
import { MerchantPageHeader } from "@/components/merchant/MerchantPageHeader";
import { useVoiceilaToast } from "@/components/VoiceilaToast";
import { useUiHint } from "@/lib/merchant/use-ui-hint";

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
  if (refundTotal >= row.total_amount - 0.01) return { label: "已退", cls: "bg-indigo-50 text-indigo-800" };
  return { label: "部分退货", cls: "bg-amber-50 text-amber-900" };
}

export default function OrdersPage() {
  const supabase = useMemo(() => createAppDbClient(), []);
  const { toast } = useVoiceilaToast();
  const { storeId, storeName } = useCurrentStore();
  const { hintFocus, hintClick } = useUiHint();
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [memberFilter, setMemberFilter] = useState("");
  const [staffFilter, setStaffFilter] = useState("");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [refundMap, setRefundMap] = useState<Record<string, number>>({});
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const PAGE_SIZE = 50;
  const [detail, setDetail] = useState<null | { order: OrderRow; lines: LineRow[] }>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refundQty, setRefundQty] = useState<Record<string, number>>({});

  const load = useCallback(async (pageOverride?: number) => {
    if (!storeId) return;
    setLoading(true);
    const p = pageOverride ?? page;
    const params = new URLSearchParams({
      storeId,
      page: String(p),
      pageSize: String(PAGE_SIZE),
    });
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    if (staffFilter.trim()) params.set("staff", staffFilter.trim());
    if (memberFilter.trim()) params.set("member", memberFilter.trim());
    const res = await fetch(`/api/orders/list?${params}`, { credentials: "include" });
    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      orders?: OrderRow[];
      total?: number;
      refundMap?: Record<string, number>;
    };
    if (!res.ok || !data.ok) {
      toast(`加载失败：${data.message ?? res.statusText}`, "error");
      setLoading(false);
      return;
    }
    setOrders(data.orders ?? []);
    setTotalCount(data.total ?? 0);
    setRefundMap(data.refundMap ?? {});
    setLoading(false);
  }, [storeId, page, dateFrom, dateTo, memberFilter, staffFilter, toast]);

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
    const lines = active.map((l) => {
      const rq = refundQty[l.id] ?? 0;
      const linePortion =
        Math.round(rq * l.unit_price * (1 - Math.min(100, l.discount_percent) / 100) * 100) / 100;
      refundTotal += linePortion;
      return {
        inventory_item_id: l.inventory_item_id,
        product_code: l.product_code,
        style: l.style,
        color: l.color,
        size: l.size,
        return_qty: rq,
        max_qty: l.quantity,
        unit_price: l.unit_price,
        discount_percent: l.discount_percent,
        line_total: linePortion,
      };
    });
    const orderNo = genOrderNo("R");
    const res = await fetch("/api/sales/refund", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId,
        orderNo,
        refOrderId: detail.order.id,
        salesStaff: detail.order.sales_staff ?? "店员",
        refundTotal,
        lines,
      }),
    });
    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      orderNo?: string;
      alipayGatewayRefunded?: boolean;
      alipayRefundAmount?: number;
      gatewayMessage?: string;
    };
    if (!res.ok || !data.ok) {
      toast(data.message ?? "退货失败", "error");
      return;
    }
    const extra =
      data.alipayGatewayRefunded && (data.alipayRefundAmount ?? 0) > 0
        ? `，${data.gatewayMessage ?? `支付宝已退 ¥${data.alipayRefundAmount?.toFixed(2)}`}`
        : "";
    toast(`退货成功，单号 ${data.orderNo ?? orderNo}，已回补库存${extra}`, "success");
    setDetail(null);
    void load();
  }

  async function voidOrder(o: OrderRow) {
    if (!confirm("确认作废？将回补库存并标记作废。")) return;
    if (o.order_kind !== "sale") {
      toast("仅销售单可作废", "error");
      return;
    }
    const res = await fetch("/api/sales/void", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storeId: o.store_id,
        orderId: o.id,
        orderNo: o.order_no,
      }),
    });
    const data = (await res.json()) as { ok?: boolean; message?: string };
    if (!res.ok || !data.ok) {
      toast(`作废失败：${data.message ?? res.statusText}`, "error");
      return;
    }
    toast("订单已作废，库存已回补", "success");
    setDetail(null);
    void load();
  }

  function printReceipt() {
    setPrintOpen(true);
    window.setTimeout(() => {
      window.print();
      setPrintOpen(false);
    }, 300);
  }

  async function copyReceiptFromDetail() {
    if (!detail) return;
    const text = buildOrderDetailReceiptText({
      orderNo: detail.order.order_no,
      storeName: storeName ?? "门店",
      createdAt: new Date(detail.order.created_at).toLocaleString(),
      staff: detail.order.sales_staff,
      totalAmount: detail.order.total_amount,
      paidCash: detail.order.paid_cash,
      paidAlipay: detail.order.paid_alipay,
      paidWechat: detail.order.paid_wechat,
      paidCard: detail.order.paid_card,
      pointsDeduct: detail.order.points_deduct_amount,
      couponDiscount: detail.order.coupon_discount,
      lines: detail.lines.map((l) => ({
        style: l.style,
        productCode: l.product_code,
        color: l.color,
        size: l.size,
        quantity: l.quantity,
        unitPrice: Number(l.unit_price),
        lineTotal: Number(l.line_total),
      })),
    });
    const ok = await copyTextToClipboard(text);
    toast(ok ? "小票已复制" : "复制失败", ok ? "success" : "error");
  }

  async function copyReceiptForOrder(o: OrderRow) {
    const { data: lines } = await supabase.from("sales_order_items").select("*").eq("order_id", o.id);
    const list = (lines as LineRow[]) ?? [];
    const text = buildOrderDetailReceiptText({
      orderNo: o.order_no,
      storeName: storeName ?? "门店",
      createdAt: new Date(o.created_at).toLocaleString(),
      staff: o.sales_staff,
      totalAmount: o.total_amount,
      paidCash: o.paid_cash,
      paidAlipay: o.paid_alipay,
      paidWechat: o.paid_wechat,
      paidCard: o.paid_card,
      pointsDeduct: o.points_deduct_amount,
      couponDiscount: o.coupon_discount,
      lines: list.map((l) => ({
        style: l.style,
        productCode: l.product_code,
        color: l.color,
        size: l.size,
        quantity: l.quantity,
        unitPrice: Number(l.unit_price),
        lineTotal: Number(l.line_total),
      })),
    });
    const ok = await copyTextToClipboard(text);
    toast(ok ? "小票已复制" : "复制失败", ok ? "success" : "error");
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
    await exportExcelClient(`历史开单_${Date.now()}`, [{ name: "订单", rows }], (msg) => toast(msg, "info"));
    toast("已导出", "success");
  }

  return (
    <div className="merchant-page merchant-page--h5">
      <MerchantPageHeader title="历史开单" subtitle="查询、作废、退货与导出历史销售订单" />

      <section className="merchant-filter-bar mx-3 md:mx-0">
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          onFocus={hintFocus("orders.date-filter")}
          className="merchant-input"
        />
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="merchant-input" />
        <input
          value={memberFilter}
          onChange={(e) => setMemberFilter(e.target.value)}
          onFocus={hintFocus("orders.member-filter")}
          placeholder="会员手机/编号/姓名"
          className="merchant-input merchant-input--wide"
        />
        <input
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
          placeholder="销售员"
          className="merchant-input merchant-input--staff"
        />
        <button
          type="button"
          onClick={() => {
            setPage(0);
            void load(0);
          }}
          className="merchant-btn-primary"
        >
          筛选
        </button>
        <button type="button" onClick={hintClick("orders.export", exportList)} className="merchant-btn-outline">
          导出 Excel
        </button>
      </section>

      <div className="merchant-mobile-list">
        {loading ? (
          <p className="text-center text-sm text-gray-500">加载中…</p>
        ) : (
          orders.map((o) => {
            const rt = refundMap[o.id] ?? 0;
            const st = statusBadge(o, rt);
            return (
              <article key={o.id} className="merchant-mobile-card">
                <div className="merchant-mobile-card__head">
                  <div>
                    <p className="merchant-mobile-card__title">{o.order_kind === "sale" ? "销售单" : "退款单"}</p>
                    <p className="merchant-mobile-card__meta font-mono">{o.order_no}</p>
                  </div>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${st.cls}`}>{st.label}</span>
                </div>
                <div className="merchant-mobile-card__row">
                  <span>{new Date(o.created_at).toLocaleString()}</span>
                  <span className="merchant-mobile-card__amount">¥{Number(o.total_amount).toFixed(2)}</span>
                </div>
                <div className="merchant-mobile-card__row">
                  <span>销售员：{o.sales_staff ?? "-"}</span>
                </div>
                <div className="merchant-mobile-card__actions">
                  <button type="button" onClick={() => void openDetail(o)} className="merchant-btn-ghost">
                    详情
                  </button>
                  {o.order_kind === "sale" && o.lifecycle_status !== "voided" ? (
                    <>
                      <button type="button" onClick={() => void voidOrder(o)} className="merchant-btn-ghost text-red-600">
                        作废
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyReceiptForOrder(o)}
                        className="merchant-btn-ghost md:hidden"
                      >
                        复制小票
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await openDetail(o);
                          setPrintOpen(true);
                          window.setTimeout(() => window.print(), 200);
                        }}
                        className="merchant-btn-ghost hidden md:inline-flex"
                      >
                        打印
                      </button>
                    </>
                  ) : null}
                </div>
              </article>
            );
          })
        )}
      </div>

      <div className="merchant-desktop-only merchant-table-wrap">
        <table className="merchant-table min-w-[800px]">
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
                        <button type="button" onClick={() => void openDetail(o)} className="text-xs text-[#6366f1]">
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

      <div className="flex items-center justify-center gap-3 text-sm text-gray-600">
        <button
          type="button"
          disabled={loading || page <= 0}
          onClick={() => setPage((p) => Math.max(0, p - 1))}
          className="merchant-btn-outline px-3 py-1 disabled:opacity-40"
        >
          上一页
        </button>
        <span>
          第 {page + 1} / {Math.max(1, Math.ceil(totalCount / PAGE_SIZE))} 页（共 {totalCount} 条）
        </span>
        <button
          type="button"
          disabled={loading || (page + 1) * PAGE_SIZE >= totalCount}
          onClick={() => setPage((p) => p + 1)}
          className="merchant-btn-outline px-3 py-1 disabled:opacity-40"
        >
          下一页
        </button>
      </div>

      {detail ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl print:shadow-none">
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
              <ul className="mt-3 space-y-2 border-t pt-2 text-sm">
                {groupOrderLinesByProductCode(detail.lines).map((g) => (
                  <li key={g.productCode || g.style}>
                    <p className="font-medium">
                      {g.style} <span className="font-mono text-xs text-gray-500">{g.productCode}</span> ×{g.totalQty} → ¥
                      {g.totalAmount.toFixed(2)}
                    </p>
                    {g.lines.length > 1 ? (
                      <ul className="mt-1 space-y-0.5 pl-3 text-xs text-gray-600">
                        {g.lines.map((l) => (
                          <li key={l.id}>
                            {l.color}/{l.size} ×{l.quantity} @¥{l.unit_price} 折{l.discount_percent}%
                          </li>
                        ))}
                      </ul>
                    ) : g.lines[0] ? (
                      <p className="text-xs text-gray-500">
                        {g.lines[0].color}/{g.lines[0].size} @¥{g.lines[0].unit_price}
                      </p>
                    ) : null}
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
                    className="merchant-btn-primary mt-3"
                  >
                    提交退货
                  </button>
                </div>
              ) : null}
            </div>
            <div className="mt-4 flex justify-end gap-2 print:hidden">
              <button type="button" onClick={() => setDetail(null)} className="merchant-btn-outline">
                关闭
              </button>
              <button type="button" onClick={() => void copyReceiptFromDetail()} className="merchant-btn-primary md:hidden">
                复制小票
              </button>
              <button type="button" onClick={printReceipt} className="merchant-btn-primary hidden md:inline-flex">
                打印小票
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
