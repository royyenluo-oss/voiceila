"use client";

import { useEffect, useState } from "react";

type CrmRow = {
  id: string;
  province: string;
  city: string;
  district: string;
  address: string;
  shopName: string;
  contactName: string;
  contactPhone: string;
  statusLabel: string;
  isChain: boolean;
  storeCount: number;
  staffName: string | null;
  staffEmployeeNo: string | null;
  createdAt: string;
};

export default function StaffCrmPage() {
  const [items, setItems] = useState<CrmRow[]>([]);
  const [scope, setScope] = useState<"all" | "mine">("mine");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/staff/crm", { credentials: "include" });
        const text = await r.text();
        let j: { items?: CrmRow[]; scope?: "all" | "mine"; error?: string } = {};
        if (text) {
          try {
            j = JSON.parse(text) as typeof j;
          } catch {
            setError("服务器返回异常，请刷新重试");
            return;
          }
        }
        if (!r.ok) {
          setError(j.error ?? "加载失败");
          return;
        }
        setItems(j.items ?? []);
        setScope(j.scope ?? "mine");
      } catch (e) {
        setError(e instanceof Error ? e.message : "加载失败");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <p className="text-sm text-slate-500">加载中…</p>;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-gray-800">CRM</h2>
        <p className="mt-1 text-sm text-gray-500">
          {scope === "all" ? "全部员工推广的店铺客户" : "我推广的店铺客户"}
        </p>
      </div>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1100px] text-left text-sm">
          <thead>
            <tr className="border-b text-slate-500">
              {scope === "all" ? <th className="py-2 pr-3">归属员工</th> : null}
              <th className="py-2 pr-3">省</th>
              <th className="py-2 pr-3">市</th>
              <th className="py-2 pr-3">区</th>
              <th className="py-2 pr-3">地址</th>
              <th className="py-2 pr-3">店铺名称</th>
              <th className="py-2 pr-3">名字</th>
              <th className="py-2 pr-3">手机号</th>
              <th className="py-2 pr-3">状态</th>
              <th className="py-2 pr-3">是否连锁</th>
              <th className="py-2">连锁店数量</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.id} className="border-b border-slate-100">
                {scope === "all" ? (
                  <td className="py-2 pr-3">{row.staffName ?? "—"}{row.staffEmployeeNo ? ` (${row.staffEmployeeNo})` : ""}</td>
                ) : null}
                <td className="py-2 pr-3">{row.province || "—"}</td>
                <td className="py-2 pr-3">{row.city || "—"}</td>
                <td className="py-2 pr-3">{row.district || "—"}</td>
                <td className="py-2 pr-3 max-w-[160px] truncate" title={row.address}>{row.address || "—"}</td>
                <td className="py-2 pr-3">{row.shopName || "—"}</td>
                <td className="py-2 pr-3">{row.contactName || "—"}</td>
                <td className="py-2 pr-3 font-mono">{row.contactPhone || "—"}</td>
                <td className="py-2 pr-3">
                  <span className={row.statusLabel === "使用中" ? "text-emerald-700" : "text-amber-700"}>
                    {row.statusLabel}
                  </span>
                </td>
                <td className="py-2 pr-3">{row.isChain ? "是" : "否"}</td>
                <td className="py-2">{row.storeCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!items.length ? <p className="py-8 text-center text-sm text-slate-500">暂无客户数据</p> : null}
      </div>
    </div>
  );
}
