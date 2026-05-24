"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  clearWechatLoginBridge,
  readWechatLoginBridge,
  WECHAT_LOGIN_BRIDGE_KEY,
  WECHAT_LOGIN_CHANNEL,
} from "@/lib/auth/wechat-login-bridge";
import { isWechatLoginMessage } from "@/lib/auth/wechat-login-message";
import { isValidCnMobile, normalizePhone } from "@/lib/auth/phone-utils";

const AGREEMENT_WARN =
  "请先勾选「已阅读并同意《用户协议》和《隐私政策》」";

function detectMiniProgram(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { __wxjs_environment?: string };
  if (w.__wxjs_environment === "miniprogram") return true;
  return /miniProgram/i.test(navigator.userAgent || "");
}

export function LoginScreen() {
  const router = useRouter();

  const [isMiniProgram, setIsMiniProgram] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [agreementWarn, setAgreementWarn] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [wechatPolling, setWechatPolling] = useState(false);
  const [wechatPollState, setWechatPollState] = useState<string | null>(null);

  const finishWechatLogin = useCallback(
    (userId: string) => {
      try {
        localStorage.setItem(
          "voiceila_session",
          JSON.stringify({ userId, phone: "", at: Date.now(), channel: "wechat" })
        );
      } catch {
        /* ignore */
      }
      clearWechatLoginBridge();
      setWechatPolling(false);
      setWechatPollState(null);
      setStatusNote("");
      setAgreementWarn("");
      router.replace("/store-select");
      router.refresh();
    },
    [router]
  );

  const handleWechatBridgeMessage = useCallback(
    (data: unknown) => {
      if (!isWechatLoginMessage(data)) return;
      if (data.status === "ok") {
        finishWechatLogin(data.userId);
      } else {
        setStatusNote(data.message);
        setWechatPolling(false);
        setWechatPollState(null);
        clearWechatLoginBridge();
      }
    },
    [finishWechatLogin]
  );

  useEffect(() => {
    setIsMiniProgram(detectMiniProgram());
    const err = new URLSearchParams(window.location.search).get("wechat_error");
    if (err) setStatusNote(decodeURIComponent(err));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch("/api/auth/session", { credentials: "include" });
        const j = (await r.json()) as { user?: { id: string } | null };
        if (!cancelled && j.user?.id) router.replace("/store-select");
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setInterval(() => setCountdown((c) => (c <= 1 ? 0 : c - 1)), 1000);
    return () => clearInterval(t);
  }, [countdown]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      handleWechatBridgeMessage(ev.data);
    };
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== WECHAT_LOGIN_BRIDGE_KEY || !ev.newValue) return;
      try {
        handleWechatBridgeMessage(JSON.parse(ev.newValue));
      } catch {
        /* ignore */
      }
    };
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(WECHAT_LOGIN_CHANNEL);
      channel.onmessage = (ev) => handleWechatBridgeMessage(ev.data);
    } catch {
      /* ignore */
    }

    window.addEventListener("message", onMessage);
    window.addEventListener("storage", onStorage);
    const pending = readWechatLoginBridge();
    if (pending) handleWechatBridgeMessage(pending);

    return () => {
      window.removeEventListener("message", onMessage);
      window.removeEventListener("storage", onStorage);
      channel?.close();
    };
  }, [handleWechatBridgeMessage]);

  useEffect(() => {
    if (!wechatPolling) return;

    const tick = async () => {
      const bridged = readWechatLoginBridge();
      if (bridged) {
        handleWechatBridgeMessage(bridged);
        return;
      }

      try {
        const sessionRes = await fetch("/api/auth/session", {
          credentials: "include",
          cache: "no-store",
        });
        const sessionJ = (await sessionRes.json()) as { user?: { id: string } | null };
        if (sessionJ.user?.id) {
          finishWechatLogin(sessionJ.user.id);
          return;
        }
      } catch {
        /* ignore */
      }

      if (!wechatPollState) return;
      try {
        const res = await fetch(`/api/auth/wechat/poll?state=${encodeURIComponent(wechatPollState)}`);
        const j = (await res.json()) as {
          status?: string;
          userId?: string;
          message?: string;
        };
        if (j.status === "ok" && j.userId) {
          finishWechatLogin(j.userId);
        } else if (j.status === "error") {
          setStatusNote(j.message ?? "微信登录失败");
          setWechatPolling(false);
          setWechatPollState(null);
        }
      } catch {
        /* ignore */
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), 500);
    return () => clearInterval(timer);
  }, [wechatPolling, wechatPollState, finishWechatLogin, handleWechatBridgeMessage]);

  const phoneOk = isValidCnMobile(phone);
  const codeOk = code.trim().length >= 4;
  const canSendCode = agreed && phoneOk && countdown === 0 && !loading;
  const canSubmitPhone = agreed && phoneOk && codeOk && !loading;

  function requireAgreement(): boolean {
    if (agreed) {
      setAgreementWarn("");
      return true;
    }
    setAgreementWarn(AGREEMENT_WARN);
    return false;
  }

  const persistSession = useCallback((userId: string, p: string) => {
    try {
      localStorage.setItem(
        "voiceila_session",
        JSON.stringify({
          userId,
          phone: p,
          at: Date.now(),
          channel: "phone",
        })
      );
    } catch {
      /* ignore quota */
    }
  }, []);

  async function handleSendCode() {
    setStatusNote("");
    if (!requireAgreement()) return;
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
      const j = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok) {
        setStatusNote(j.message ?? `获取失败（${res.status}）`);
        return;
      }
      if (j.message) setStatusNote(j.message);
      setCountdown(60);
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : "网络错误");
    } finally {
      setLoading(false);
    }
  }

  async function handlePhoneLogin() {
    setStatusNote("");
    if (!requireAgreement()) return;
    if (!canSubmitPhone) return;
    setLoading(true);
    try {
      const res = await fetch("/api/auth/phone-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ phone: normalizePhone(phone), code: code.trim() }),
      });
      const j = (await res.json()) as { user?: { id: string; phone: string }; message?: string };
      if (!res.ok) {
        setStatusNote(j.message ?? "登录失败");
        return;
      }
      if (!j.user?.id) {
        setStatusNote("登录失败：未返回用户信息");
        return;
      }
      persistSession(j.user.id, j.user.phone ?? normalizePhone(phone));
      router.replace("/store-select");
      router.refresh();
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : "登录异常");
    } finally {
      setLoading(false);
    }
  }

  async function handleOpenWechatScan() {
    setStatusNote("");
    if (!requireAgreement()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/auth/wechat/qrcode");
      const j = (await res.json()) as {
        ok?: boolean;
        qrUrl?: string;
        state?: string;
        error?: string;
      };
      if (!res.ok || !j.ok || !j.qrUrl || !j.state) {
        setStatusNote(j.error ?? "无法打开微信登录");
        return;
      }
      const tab = window.open(j.qrUrl, "_blank");
      if (!tab) {
        setStatusNote("浏览器拦截了新窗口，请允许弹窗后重试");
        return;
      }
      setWechatPollState(j.state);
      setWechatPolling(true);
      setStatusNote("请在新窗口使用微信扫码，成功后将自动进入系统");
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : "打开微信登录失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-[100dvh] flex-col bg-gradient-to-br from-slate-50 via-indigo-50/40 to-violet-50/50 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col px-4 sm:px-6">
        <header className="pt-2 text-center sm:pt-6">
          <h1 className="text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">Voiceila</h1>
        </header>

        <section className="mt-6 flex-1 sm:mt-8">
          <div className="rounded-2xl border border-gray-200/90 bg-white p-5 shadow-sm sm:p-6">
            <label className="block text-xs font-medium text-gray-500">手机号</label>
            <input
              inputMode="numeric"
              autoComplete="tel"
              maxLength={11}
              placeholder="请输入手机号"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
              className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base outline-none ring-indigo-500/30 focus:border-indigo-500 focus:ring-4"
            />
            <p className="mt-1 text-xs text-gray-400">仅支持中国大陆 11 位手机号</p>

            <div className="mt-4 flex gap-2">
              <div className="min-w-0 flex-1">
                <label className="block text-xs font-medium text-gray-500">验证码</label>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={8}
                  placeholder="请输入验证码"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 8))}
                  className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-3 text-base outline-none ring-indigo-500/30 focus:border-indigo-500 focus:ring-4"
                />
              </div>
              <div className="flex shrink-0 flex-col justify-end">
                <button
                  type="button"
                  disabled={!canSendCode}
                  onClick={handleSendCode}
                  className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-3 text-sm font-medium text-indigo-800 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {countdown > 0 ? `${countdown}s` : "获取验证码"}
                </button>
              </div>
            </div>

            <label className="mt-5 flex cursor-pointer items-start gap-3 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  if (e.target.checked) setAgreementWarn("");
                }}
                className="mt-1 h-4 w-4 shrink-0 rounded border-gray-300 text-indigo-600"
              />
              <span className="leading-relaxed">
                已阅读并同意
                <Link href="/terms" className="text-indigo-600 underline-offset-2 hover:underline" target="_blank">
                  《用户协议》
                </Link>
                和
                <Link href="/privacy" className="text-indigo-600 underline-offset-2 hover:underline" target="_blank">
                  《隐私政策》
                </Link>
              </span>
            </label>

            <button
              type="button"
              disabled={!canSubmitPhone}
              onClick={handlePhoneLogin}
              className="mt-6 w-full rounded-xl bg-indigo-600 py-3.5 text-base font-semibold text-white shadow-md transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:shadow-none"
            >
              {loading && !wechatPolling ? "登录中…" : "登录 / 注册"}
            </button>

            {!isMiniProgram ? (
              <div className="mt-5 flex flex-col items-center gap-3">
                <span className="text-sm text-gray-500">其他登录方式</span>
                <button
                  type="button"
                  title="微信扫码登录"
                  aria-label="微信扫码登录"
                  onClick={handleOpenWechatScan}
                  disabled={loading}
                  className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm transition hover:border-green-200 hover:bg-green-50 disabled:opacity-50"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/wechat-login.svg" alt="" width={28} height={28} className="h-7 w-7 object-contain" />
                </button>
                {agreementWarn ? (
                  <p className="text-center text-sm leading-relaxed text-red-600">{agreementWarn}</p>
                ) : null}
                {!agreementWarn && statusNote ? (
                  <p className="text-center text-sm leading-relaxed text-gray-600">{statusNote}</p>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>
      </div>

      <div
        style={{
          textAlign: "center",
          fontSize: 12,
          color: "#666",
          marginTop: 30,
          paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))",
        }}
      >
        ©2026-现在 zhihongxuan.com 版权所有 沪ICP备2026020917号
      </div>
    </main>
  );
}
