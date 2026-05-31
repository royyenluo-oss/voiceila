"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type AdminRow = {
  id: string;
  phone: string;
  displayName: string;
  role: string;
  isActive: boolean;
  activatedAt: string | null;
  createdAt: string;
  createdByPhone: string | null;
};

export default function AdminAccountsPage() {
  const router = useRouter();
  const [list, setList] = useState<AdminRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const r = await fetch("/api/admin/admins", { credentials: "include" });
      const j = (await r.json()) as { ok?: boolean; admins?: AdminRow[]; error?: string };
      if (r.status === 403) {
        router.replace("/admin/merchants");
        return;
      }
      if (!r.ok) {
        setError(j.error ?? "加载失败");
        return;
      }
      setList(j.admins ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "加载失败");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [router]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    setSaving(true);
    try {
      const res = await fetch("/api/admin/admins", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: name.trim(), phone: phone.trim() }),
      });
      const j = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setError(j.error ?? "添加失败");
        return;
      }
      setMessage(j.message ?? "已添加");
      setName("");
      setPhone("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "添加失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-slate-500">加载中…</p>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-800">管理员账号</h2>
        <p className="mt-1 text-sm text-gray-500">
          超级管理员固定为 13817086508、13248369692。可添加普通管理员，手机号首次短信验证码登录后生效。
        </p>
      </div>

      <form onSubmit={handleAdd} className="max-w-md space-y-3 rounded-xl border border-slate-200 p-4">
        <h3 className="text-sm font-semibold text-slate-800">添加普通管理员</h3>
        <label className="block text-sm">
          姓名
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-lg border px-3 py-2"
            placeholder="张三"
          />
        </label>
        <label className="block text-sm">
          手机号（登录账号）
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
            className="mt-1 w-full rounded-lg border px-3 py-2"
            placeholder="11 位手机号"
          />
        </label>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {saving ? "提交中…" : "添加"}
        </button>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-600">{message}</p> : null}
      </form>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b text-slate-500">
              <th className="py-2 pr-4">姓名</th>
              <th className="py-2 pr-4">手机号</th>
              <th className="py-2 pr-4">角色</th>
              <th className="py-2 pr-4">状态</th>
              <th className="py-2">首次登录</th>
            </tr>
          </thead>
          <tbody>
            {list.map((a) => (
              <tr key={a.id} className="border-b border-slate-100">
                <td className="py-2 pr-4">{a.displayName}</td>
                <td className="py-2 pr-4 font-mono">{a.phone}</td>
                <td className="py-2 pr-4">{a.role === "super" ? "超级管理员" : "普通管理员"}</td>
                <td className="py-2 pr-4">
                  {a.activatedAt ? (
                    <span className="text-emerald-700">已生效</span>
                  ) : (
                    <span className="text-amber-700">待首次登录</span>
                  )}
                </td>
                <td className="py-2 text-slate-500">{a.activatedAt ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
