"use client";

import { useCallback, useEffect, useState } from "react";

type OrderRow = {
  id: string;
  orderNo: string;
  transactionId: string | null;
  outTradeNo: string | null;
  serviceLabel: string | null;
  amountYuan: string;
  status: string;
  payChannel: string | null;
  startsAt: string | null;
  endsAt: string | null;
  paidAt: string | null;
  shopName: string;
  contactPhone: string;
  referrerName: string | null;
  referrerPhone: string | null;
  commissionFen: number | null;
  errorMessage: string | null;
  createdAt: string;
};

const STATUS_LABEL: Record<string, string> = {
  draft: "未提交",
  unpaid: "未支付",
  failed: "支付失败",
  paid: "支付成功",
  refunded: "已退款",
  partial_refunded: "部分退款",
};

function fmt(v: string | null) {
  if (!v) return "—";
  try {
    return new Date(v).toLocaleString("zh-CN");
  } catch {
    return v;
  }
}

export default function StaffSubscriptionOrdersPage() {
  const [items, setItems] = useState<OrderRow[]>([]);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const q = status ? `?status=${encodeURIComponent(status)}` : "";
      const res = await fetch(`/api/staff/subscription-orders${q}`, { credentials: "include" });
      const j = (await res.json()) as { ok?: boolean; items?: OrderRow[]; error?: string };
      if (!res.ok || !j.ok) throw new Error(j.error ?? "加载失败");
      setItems(j.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function refund(orderId: string, mode: "full" | "prorated") {
    const tip =
      mode === "full"
        ? "确认全额原路退回？"
        : "确认按未使用时间比例退款（原路退支付宝）？";
    if (!window.confirm(tip)) return;
    setBusyId(orderId);
    try {
      const res = await fetch("/api/staff/subscription-orders", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refund", orderId, mode }),
      });
      const j = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !j.ok) throw new Error(j.error ?? "退款失败");
      await load();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "退款失败");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">服务订阅订单</h1>
          <p className="mt-1 text-sm text-gray-500">平台套餐订单；支付成功后可在此发起退款。佣金字段预留，后续计算。</p>
        </div>
        <label className="text-sm text-gray-600">
          状态
          <select
            className="ml-2 rounded-lg border border-gray-200 px-2 py-1.5"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">全部</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      {loading ? <p className="text-sm text-gray-500">加载中…</p> : null}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500">
            <tr>
              <th className="px-3 py-2">订单号</th>
              <th className="px-3 py-2">支付号</th>
              <th className="px-3 py-2">商户</th>
              <th className="px-3 py-2">服务内容</th>
              <th className="px-3 py-2">生效 / 截止</th>
              <th className="px-3 py-2">邀请人</th>
              <th className="px-3 py-2">佣金</th>
              <th className="px-3 py-2">付款</th>
              <th className="px-3 py-2">状态</th>
              <th className="px-3 py-2">操作</th>
            </tr>
          </thead>
          <tbody>
            {items.map((o) => (
              <tr key={o.id} className="border-t border-gray-100 align-top">
                <td className="px-3 py-2 font-mono text-xs">{o.orderNo}</td>
                <td className="px-3 py-2 font-mono text-xs">
                  <div>{o.transactionId || "—"}</div>
                  <div className="text-gray-400">{o.outTradeNo || ""}</div>
                </td>
                <td className="px-3 py-2">
                  <div>{o.shopName || "—"}</div>
                  <div className="text-xs text-gray-400">{o.contactPhone}</div>
                </td>
                <td className="px-3 py-2">
                  <div>{o.serviceLabel || "—"}</div>
                  <div className="text-xs text-gray-500">¥{o.amountYuan}</div>
                </td>
                <td className="px-3 py-2 text-xs">
                  <div>{fmt(o.startsAt)}</div>
                  <div>{fmt(o.endsAt)}</div>
                </td>
                <td className="px-3 py-2 text-xs">
                  {o.referrerName || o.referrerPhone ? (
                    <>
                      <div>{o.referrerName || "—"}</div>
                      <div className="text-gray-400">{o.referrerPhone}</div>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-3 py-2 text-xs text-gray-400">—</td>
                <td className="px-3 py-2 text-xs">
                  {o.payChannel === "alipay" ? "支付宝" : o.payChannel === "wechat" ? "微信" : "—"}
                </td>
                <td className="px-3 py-2">
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs">
                    {STATUS_LABEL[o.status] ?? o.status}
                  </span>
                  {o.errorMessage ? <div className="mt-1 text-xs text-red-500">{o.errorMessage}</div> : null}
                </td>
                <td className="px-3 py-2">
                  {o.status === "paid" || o.status === "partial_refunded" ? (
                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        className="text-left text-xs text-indigo-600 hover:underline disabled:opacity-50"
                        onClick={() => void refund(o.id, "full")}
                      >
                        全额退款
                      </button>
                      <button
                        type="button"
                        disabled={busyId === o.id}
                        className="text-left text-xs text-indigo-600 hover:underline disabled:opacity-50"
                        onClick={() => void refund(o.id, "prorated")}
                      >
                        按使用期退
                      </button>
                    </div>
                  ) : (
                    <span className="text-xs text-gray-400">—</span>
                  )}
                </td>
              </tr>
            ))}
            {!loading && items.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-3 py-8 text-center text-gray-400">
                  暂无订单
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
