"use client";

import { useCallback, useEffect, useState } from "react";

type LogRow = {
  id: string;
  category: string;
  action: string;
  level: string;
  message: string;
  actor_phone: string | null;
  created_at: string;
};

const CATEGORIES = ["", "sms", "auth", "admin", "merchant", "error", "system"];

export default function AdminLogsPage() {
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState("");
  const [level, setLevel] = useState("");
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (level) params.set("level", level);
    if (q.trim()) params.set("q", q.trim());
    params.set("limit", "200");
    try {
      const r = await fetch(`/api/admin/audit-logs?${params}`, { credentials: "include" });
      const j = (await r.json()) as { ok?: boolean; logs?: LogRow[]; total?: number; error?: string };
      if (r.ok) {
        setLogs(j.logs ?? []);
        setTotal(j.total ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [category, level, q]);

  useEffect(() => {
    void load();
  }, [load]);

  function exportExcel() {
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (level) params.set("level", level);
    if (q.trim()) params.set("q", q.trim());
    params.set("export", "1");
    params.set("limit", "5000");
    window.open(`/api/admin/audit-logs?${params}`, "_blank");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">运营日志</h2>
          <p className="mt-1 text-sm text-gray-500">保留近 30 天：短信、登录、账号、报错等</p>
        </div>
        <button
          type="button"
          onClick={exportExcel}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        >
          导出 Excel
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border px-2 py-1.5 text-sm"
        >
          {CATEGORIES.map((c) => (
            <option key={c || "all"} value={c}>
              {c || "全部分类"}
            </option>
          ))}
        </select>
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          className="rounded-lg border px-2 py-1.5 text-sm"
        >
          <option value="">全部级别</option>
          <option value="info">info</option>
          <option value="warn">warn</option>
          <option value="error">error</option>
        </select>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜索说明/手机号"
          className="min-w-[180px] flex-1 rounded-lg border px-3 py-1.5 text-sm"
        />
        <button type="button" onClick={() => void load()} className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white">
          筛选
        </button>
      </div>

      <p className="text-xs text-slate-500">共 {total} 条（当前显示 {logs.length} 条）</p>

      {loading ? (
        <p className="text-sm text-slate-500">加载中…</p>
      ) : (
        <div className="max-h-[60vh] overflow-auto rounded-lg border">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="sticky top-0 bg-slate-50">
              <tr>
                <th className="p-2">时间</th>
                <th className="p-2">分类</th>
                <th className="p-2">动作</th>
                <th className="p-2">级别</th>
                <th className="p-2">说明</th>
                <th className="p-2">操作人</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="p-2 whitespace-nowrap text-slate-500">{row.created_at}</td>
                  <td className="p-2">{row.category}</td>
                  <td className="p-2">{row.action}</td>
                  <td className="p-2">
                    <span
                      className={
                        row.level === "error" ? "text-red-600" : row.level === "warn" ? "text-amber-600" : ""
                      }
                    >
                      {row.level}
                    </span>
                  </td>
                  <td className="p-2 max-w-md truncate" title={row.message}>
                    {row.message}
                  </td>
                  <td className="p-2 font-mono">{row.actor_phone ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
