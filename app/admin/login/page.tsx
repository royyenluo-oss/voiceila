"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";

export default function AdminLoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleLogin() {
    setMessage("");
    if (!isValidCnMobile(phone)) {
      setMessage("请输入超级管理员手机号");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/admin-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phone: normalizePhone(phone), code: code.trim() }),
      });
      const j = (await res.json()) as { message?: string; ok?: boolean };
      if (!res.ok) {
        setMessage(j.message ?? "登录失败");
        return;
      }
      router.replace("/admin/merchants");
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "网络错误");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-900 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <p className="text-center text-xs font-medium text-slate-500">Voiceila 超级管理员</p>
        <h1 className="mt-2 text-center text-2xl font-bold text-slate-900">管理后台登录</h1>
        <p className="mt-2 text-center text-sm text-slate-500">与商户登录完全独立，请使用授权手机号</p>
        <div className="mt-6 space-y-3">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
            placeholder="管理员手机号"
            className="w-full rounded-xl border px-3 py-3 text-sm"
          />
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
            placeholder="验证码（固定 888888）"
            className="w-full rounded-xl border px-3 py-3 text-sm"
          />
        </div>
        {message ? <p className="mt-3 text-sm text-red-600">{message}</p> : null}
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleLogin()}
          className="mt-6 w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {loading ? "登录中…" : "进入管理后台"}
        </button>
        <p className="mt-4 text-center text-xs text-slate-400">
          <Link href="/login" className="text-indigo-600 hover:underline">返回商户登录</Link>
        </p>
      </div>
    </main>
  );
}
