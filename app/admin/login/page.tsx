"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";

type LoginMode = "fixed" | "sms";

export default function AdminLoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [mode, setMode] = useState<LoginMode>("fixed");
  const [configLoading, setConfigLoading] = useState(true);
  const [countdown, setCountdown] = useState(0);
  const [sendingCode, setSendingCode] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/auth/admin-login-config", { cache: "no-store" });
        const j = (await res.json()) as { mode?: LoginMode };
        setMode(j.mode === "sms" ? "sms" : "fixed");
      } catch {
        setMode("fixed");
      } finally {
        setConfigLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  async function handleSendCode() {
    setMessage("");
    if (!isValidCnMobile(phone)) {
      setMessage("请输入管理员手机号");
      return;
    }
    setSendingCode(true);
    try {
      const res = await fetch("/api/auth/admin-send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: normalizePhone(phone) }),
      });
      const j = (await res.json()) as { message?: string; debugCode?: string };
      if (!res.ok) {
        setMessage(j.message ?? "发送失败");
        return;
      }
      setCountdown(60);
      if (j.debugCode) setMessage(`开发模式验证码：${j.debugCode}`);
      else setMessage("验证码已发送，6 分钟内有效");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "网络错误");
    } finally {
      setSendingCode(false);
    }
  }

  async function handleLogin() {
    setMessage("");
    if (!isValidCnMobile(phone)) {
      setMessage("请输入管理员手机号");
      return;
    }
    if (!code.trim()) {
      setMessage(mode === "sms" ? "请输入短信验证码" : "请输入验证码");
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

  const codePlaceholder = mode === "sms" ? "短信验证码（6 位）" : "验证码（固定 888888）";

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-900 p-6">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <p className="text-center text-xs font-medium text-slate-500">Voiceila 超级管理员</p>
        <h1 className="mt-2 text-center text-2xl font-bold text-slate-900">管理后台登录</h1>
        <p className="mt-2 text-center text-sm text-slate-500">与商户登录完全独立，请使用授权手机号</p>

        {!configLoading ? (
          <div
            className={`mt-4 rounded-lg px-3 py-2 text-center text-xs ${
              mode === "sms" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
            }`}
          >
            {mode === "sms" ? "已启用腾讯云短信验证码登录" : "当前为固定验证码模式（888888）"}
          </div>
        ) : null}

        <div className="mt-6 space-y-3">
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
            placeholder="管理员手机号"
            className="w-full rounded-xl border px-3 py-3 text-sm"
          />
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder={codePlaceholder}
              className="min-w-0 flex-1 rounded-xl border px-3 py-3 text-sm"
            />
            {mode === "sms" ? (
              <button
                type="button"
                disabled={sendingCode || countdown > 0 || configLoading}
                onClick={() => void handleSendCode()}
                className="shrink-0 rounded-xl border border-slate-300 px-3 py-3 text-xs text-slate-700 disabled:opacity-50"
              >
                {countdown > 0 ? `${countdown}s` : sendingCode ? "发送中" : "获取验证码"}
              </button>
            ) : null}
          </div>
        </div>
        {message ? (
          <p className={`mt-3 text-sm ${message.includes("开发模式") ? "text-emerald-600" : "text-red-600"}`}>
            {message}
          </p>
        ) : null}
        <button
          type="button"
          disabled={loading || configLoading}
          onClick={() => void handleLogin()}
          className="mt-6 w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {loading ? "登录中…" : "进入管理后台"}
        </button>
        <p className="mt-4 text-center text-xs text-slate-400">
          <Link href="/login" className="text-indigo-600 hover:underline">
            返回商户登录
          </Link>
        </p>
      </div>
    </main>
  );
}
