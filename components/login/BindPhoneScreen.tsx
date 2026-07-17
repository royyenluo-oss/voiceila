"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";
import { normalizeSmsCodeInput, SMS_CODE_LENGTH } from "@/lib/auth/sms-code";
import { parseJsonResponse } from "@/lib/api/safe-json";
import { navigateByOnboarding } from "@/lib/auth/onboarding-nav";
import { redirectMiniProgram } from "@/lib/miniprogram-bridge";
import { MerchantAuthHeader } from "@/components/layout/MerchantAuthHeader";
import "@/components/merchant/merchant-theme.css";

function detectMiniProgram(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { __wxjs_environment?: string };
  if (w.__wxjs_environment === "miniprogram") return true;
  return /miniProgram/i.test(navigator.userAgent || "");
}

function openNativeMpBindPhone() {
  redirectMiniProgram("/pages/bind-phone/bind-phone", "navigateTo");
}

export function BindPhoneScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [checking, setChecking] = useState(true);
  const [isMiniProgram, setIsMiniProgram] = useState(false);

  const phoneOk = isValidCnMobile(phone);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  const checkStatus = useCallback(async () => {
    try {
      const r = await fetch("/api/auth/bind-phone/status", { credentials: "include" });
      const j = await parseJsonResponse<{
        ok?: boolean;
        bound?: boolean;
        requireBind?: boolean;
        error?: string;
      }>(r);
      if (!r.ok) {
        if (r.status === 401) {
          router.replace("/login");
          return;
        }
        setStatusNote(j.error ?? "无法获取绑定状态");
        return;
      }
      if (j.bound || !j.requireBind) {
        await navigateByOnboarding(router);
        return;
      }
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : "网络错误");
    } finally {
      setChecking(false);
    }
  }, [router]);

  useEffect(() => {
    setIsMiniProgram(detectMiniProgram());
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  async function handleSendCode() {
    setStatusNote("");
    if (!phoneOk) {
      setStatusNote("请输入正确的 11 位中国大陆手机号");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: normalizePhone(phone) }),
      });
      const j = await parseJsonResponse<{ message?: string }>(res);
      if (!res.ok) {
        setStatusNote(j.message ?? `获取失败（${res.status}）`);
        return;
      }
      setCountdown(60);
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : "网络错误");
    } finally {
      setLoading(false);
    }
  }

  async function handleBind() {
    setStatusNote("");
    if (!phoneOk || code.trim().length < 4) return;
    setLoading(true);
    try {
      const res = await fetch("/api/auth/bind-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phone: normalizePhone(phone), code: code.trim() }),
      });
      const j = await parseJsonResponse<{ ok?: boolean; error?: string; message?: string }>(res);
      if (!res.ok) {
        setStatusNote(j.error ?? j.message ?? "绑定失败");
        return;
      }
      await navigateByOnboarding(router);
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : "绑定异常");
    } finally {
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-slate-50">
        <p className="text-sm text-gray-500">正在检查账号…</p>
      </main>
    );
  }

  return (
    <main className="merchant-shell flex min-h-[100dvh] flex-col bg-gradient-to-br from-slate-50 via-indigo-50/40 to-violet-50/50 px-4 py-6">
      <div className="mx-auto w-full max-w-lg">
        <MerchantAuthHeader
          title="绑定手机号"
          backHref={isMiniProgram ? undefined : "/login"}
          backLabel="返回"
        />
      <div className="rounded-2xl border border-gray-200/90 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-gray-900">绑定手机号</h1>
        <p className="mt-2 text-sm text-gray-500">
          微信登录须先绑定手机号方可使用系统。
        </p>

        {isMiniProgram ? (
          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={openNativeMpBindPhone}
              className="w-full rounded-xl bg-indigo-600 py-3.5 text-base font-semibold text-white"
            >
              微信手机号一键绑定
            </button>
            <p className="text-center text-xs text-gray-400">或使用短信验证码绑定</p>
          </div>
        ) : null}

        <label className="mt-6 block text-xs font-medium text-gray-500">手机号</label>
        <input
          inputMode="numeric"
          maxLength={11}
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
          className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base"
          placeholder="请输入手机号"
        />

        <div className="mt-4 flex gap-2">
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={SMS_CODE_LENGTH}
            value={code}
            onChange={(e) => setCode(normalizeSmsCodeInput(e.target.value))}
            className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-3 text-base"
            placeholder="6 位验证码"
          />
          <button
            type="button"
            disabled={!phoneOk || countdown > 0 || loading}
            onClick={handleSendCode}
            className="shrink-0 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-3 text-sm font-medium text-indigo-800 disabled:opacity-40"
          >
            {countdown > 0 ? `${countdown}s` : "获取验证码"}
          </button>
        </div>

        <button
          type="button"
          disabled={!phoneOk || code.trim().length < 4 || loading}
          onClick={handleBind}
          className="mt-6 w-full rounded-xl bg-indigo-600 py-3.5 text-base font-semibold text-white disabled:bg-gray-300"
        >
          {loading ? "提交中…" : "确认绑定并进入"}
        </button>

        {statusNote ? <p className="mt-4 text-center text-sm text-red-600">{statusNote}</p> : null}
      </div>
      </div>
    </main>
  );
}
