"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";

export default function AdminLegalConfigPage() {
  const [termsContent, setTermsContent] = useState("");
  const [privacyContent, setPrivacyContent] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/admin/system-config/legal", { credentials: "include" });
        const j = (await r.json()) as {
          ok?: boolean;
          termsContent?: string;
          privacyContent?: string;
          error?: string;
        };
        if (!r.ok) {
          setError(j.error ?? "加载失败");
          return;
        }
        setTermsContent(j.termsContent ?? "");
        setPrivacyContent(j.privacyContent ?? "");
      } catch (e) {
        setError(e instanceof Error ? e.message : "加载失败");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    setSaving(true);
    try {
      const r = await fetch("/api/admin/system-config/legal", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ termsContent, privacyContent }),
      });
      const j = (await r.json()) as { ok?: boolean; message?: string; error?: string };
      if (!r.ok || !j.ok) {
        setError(j.error ?? "保存失败");
        return;
      }
      setMessage(j.message ?? "已保存");
    } catch (err) {
      setError(err instanceof Error ? err.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="text-sm text-slate-500">加载中…</p>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-gray-800">用户协议与隐私政策</h2>
        <p className="mt-1 text-sm text-gray-500">
          支持换行（直接回车即可）。保存后
          <Link href="/terms" target="_blank" className="mx-1 text-indigo-600 underline">
            用户协议
          </Link>
          与
          <Link href="/privacy" target="_blank" className="mx-1 text-indigo-600 underline">
            隐私政策
          </Link>
          页即时更新。
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <label className="block text-sm">
          《用户协议》正文
          <textarea
            value={termsContent}
            onChange={(e) => setTermsContent(e.target.value)}
            rows={14}
            className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm leading-relaxed"
            placeholder="请输入用户协议全文，支持多行…"
          />
        </label>

        <label className="block text-sm">
          《隐私政策》正文
          <textarea
            value={privacyContent}
            onChange={(e) => setPrivacyContent(e.target.value)}
            rows={14}
            className="mt-1 w-full rounded-lg border px-3 py-2 font-mono text-sm leading-relaxed"
            placeholder="请输入隐私政策全文，支持多行…"
          />
        </label>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-600">{message}</p> : null}

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-slate-900 px-6 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? "保存中…" : "保存并发布"}
        </button>
      </form>
    </div>
  );
}
