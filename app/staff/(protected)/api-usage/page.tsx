"use client";

import { useCallback, useEffect, useState } from "react";

type UsageRow = {
  id: string;
  service_type: string;
  provider_name: string | null;
  request_summary: string | null;
  status: string;
  actor_phone: string | null;
  created_at: string;
};

type SummaryRow = {
  service_type: string;
  provider_name: string | null;
  status: string;
  cnt: number;
};

const SERVICES = ["", "sms", "ocr", "llm", "asr", "other"];

export default function AdminApiUsagePage() {
  const [records, setRecords] = useState<UsageRow[]>([]);
  const [summary, setSummary] = useState<SummaryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [serviceType, setServiceType] = useState("");
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (serviceType) params.set("serviceType", serviceType);
    if (status) params.set("status", status);
    params.set("limit", "200");
    try {
      const [listR, sumR] = await Promise.all([
        fetch(`/api/admin/api-usage?${params}`, { credentials: "include" }),
        fetch(`/api/admin/api-usage?${params}&summary=1`, { credentials: "include" }),
      ]);
      const listJ = (await listR.json()) as { records?: UsageRow[]; total?: number };
      const sumJ = (await sumR.json()) as { summary?: SummaryRow[] };
      if (listR.ok) {
        setRecords(listJ.records ?? []);
        setTotal(listJ.total ?? 0);
      }
      if (sumR.ok) setSummary(sumJ.summary ?? []);
    } finally {
      setLoading(false);
    }
  }, [serviceType, status]);

  useEffect(() => {
    void load();
  }, [load]);

  function exportExcel() {
    const params = new URLSearchParams();
    if (serviceType) params.set("serviceType", serviceType);
    if (status) params.set("status", status);
    params.set("export", "1");
    params.set("limit", "5000");
    window.open(`/api/admin/api-usage?${params}`, "_blank");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">外部调用统计</h2>
          <p className="mt-1 text-sm text-gray-500">短信、AI 等外部服务调用次数（近 30 天）</p>
        </div>
        <button type="button" onClick={exportExcel} className="rounded-lg border px-3 py-1.5 text-sm">
          导出 Excel
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          value={serviceType}
          onChange={(e) => setServiceType(e.target.value)}
          className="rounded-lg border px-2 py-1.5 text-sm"
        >
          {SERVICES.map((s) => (
            <option key={s || "all"} value={s}>
              {s || "全部服务"}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-lg border px-2 py-1.5 text-sm"
        >
          <option value="">全部状态</option>
          <option value="ok">成功</option>
          <option value="error">失败</option>
        </select>
        <button type="button" onClick={() => void load()} className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white">
          筛选
        </button>
      </div>

      {summary.length > 0 ? (
        <div className="rounded-lg border bg-slate-50 p-3">
          <p className="mb-2 text-xs font-medium text-slate-600">汇总（按服务 / 提供商 / 状态）</p>
          <div className="flex flex-wrap gap-2">
            {summary.map((s, i) => (
              <span
                key={`${s.service_type}-${s.provider_name}-${s.status}-${i}`}
                className="rounded-full bg-white px-3 py-1 text-xs shadow-sm"
              >
                {s.service_type}
                {s.provider_name ? ` · ${s.provider_name}` : ""} · {s.status}: <strong>{s.cnt}</strong>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <p className="text-xs text-slate-500">明细共 {total} 条</p>

      {loading ? (
        <p className="text-sm text-slate-500">加载中…</p>
      ) : (
        <div className="max-h-[50vh] overflow-auto rounded-lg border">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="sticky top-0 bg-slate-50">
              <tr>
                <th className="p-2">时间</th>
                <th className="p-2">服务</th>
                <th className="p-2">提供商</th>
                <th className="p-2">状态</th>
                <th className="p-2">摘要</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="p-2 whitespace-nowrap text-slate-500">{r.created_at}</td>
                  <td className="p-2">{r.service_type}</td>
                  <td className="p-2">{r.provider_name ?? "—"}</td>
                  <td className="p-2">{r.status === "ok" ? "成功" : "失败"}</td>
                  <td className="p-2 max-w-xs truncate" title={r.request_summary ?? ""}>
                    {r.request_summary ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
