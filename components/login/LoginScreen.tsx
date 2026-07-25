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
import { normalizeSmsCodeInput, SMS_CODE_LENGTH } from "@/lib/auth/sms-code";
import { fetchWechatMpConfig } from "@/lib/auth/wechat-mp-client";
import { isWechatBrowser } from "@/lib/merchant/is-wechat-browser";
import { MOBILE_H5_MEDIA } from "@/lib/merchant/is-mobile-h5";
import { navigateByOnboarding } from "@/lib/auth/onboarding-nav";
import { detectMiniProgramAsync, redirectMiniProgram } from "@/lib/miniprogram-bridge";
import { STAFF_REF_COOKIE, STAFF_REF_PARAM } from "@/lib/auth/staff-referral";
import { AGREEMENT_WARN_TEXT } from "@/lib/legal-config";
import { OfficialSiteNav } from "@/components/official/OfficialSiteNav";
import "@/components/official/official-site.css";
import "./login-screen.css";

function detectMiniProgram(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { __wxjs_environment?: string };
  if (w.__wxjs_environment === "miniprogram") return true;
  return /miniProgram/i.test(navigator.userAgent || "");
}

function IconPhone() {
  return (
    <svg className="login-input-wrap__icon" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6.6 3.4h2.2c.6 0 1 .5 1 1v1.1c0 .5-.3 1-.7 1.2l-1 .5a12 12 0 005.5 5.5l.5-1c.2-.4.7-.7 1.2-.7H16c.6 0 1 .4 1 1v2.2c0 .6-.4 1-1 1A13.6 13.6 0 013.4 4.4c0-.6.4-1 1-1z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconMessage() {
  return (
    <svg className="login-input-wrap__icon" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M5 5.5h14a2 2 0 012 2v7a2 2 0 01-2 2H10l-4.5 3v-3H5a2 2 0 01-2-2v-7a2 2 0 012-2z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LoginScreen() {
  const router = useRouter();

  const [isMiniProgram, setIsMiniProgram] = useState(false);
  const [isWechatInApp, setIsWechatInApp] = useState(false);
  const [isMobileH5, setIsMobileH5] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [agreementWarn, setAgreementWarn] = useState("");
  const [statusNote, setStatusNote] = useState("");
  const [wechatPolling, setWechatPolling] = useState(false);
  const [wechatPollState, setWechatPollState] = useState<string | null>(null);
  const [mpConfigured, setMpConfigured] = useState(false);
  const [mpLoading, setMpLoading] = useState(false);

  const finishWechatLogin = useCallback(
    async (userId: string) => {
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

      /* 确保主窗口 Cookie 与滑动续期已写入（扫码页在子窗口设置 Cookie 时主窗口可能尚未同步） */
      try {
        await fetch("/api/auth/session", { credentials: "include", cache: "no-store" });
      } catch {
        /* ignore */
      }

      await navigateByOnboarding(router);
    },
    [router]
  );

  const handleWechatBridgeMessage = useCallback(
    (data: unknown) => {
      if (!isWechatLoginMessage(data)) return;
      if (data.status === "ok") {
        void finishWechatLogin(data.userId);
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
    const syncMp = () => {
      void detectMiniProgramAsync().then((inMp) => {
        setIsMiniProgram(inMp);
        if (inMp) {
          // 清掉历史「未检测到 wx.login」等误报
          setStatusNote((prev) =>
            prev.includes("wx.login") || prev.includes("WebView") ? "" : prev
          );
          void fetchWechatMpConfig().then((j) => setMpConfigured(Boolean(j.mpConfigured)));
        }
      });
    };
    syncMp();
    setIsWechatInApp(isWechatBrowser());
    const err = new URLSearchParams(window.location.search).get("wechat_error");
    if (err) setStatusNote(decodeURIComponent(err));

    const ref = new URLSearchParams(window.location.search).get(STAFF_REF_PARAM);
    if (ref?.trim()) {
      const code = ref.trim().toUpperCase();
      document.cookie = `${STAFF_REF_COOKIE}=${encodeURIComponent(code)}; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
      try {
        sessionStorage.setItem(STAFF_REF_COOKIE, code);
      } catch {
        /* ignore */
      }
    }

    const mq = window.matchMedia(MOBILE_H5_MEDIA);
    const syncViewport = () => setIsMobileH5(mq.matches);
    syncViewport();
    mq.addEventListener("change", syncViewport);
    window.addEventListener("pageshow", syncMp);
    document.addEventListener("visibilitychange", syncMp);
    return () => {
      mq.removeEventListener("change", syncViewport);
      window.removeEventListener("pageshow", syncMp);
      document.removeEventListener("visibilitychange", syncMp);
    };
  }, []);

async function handleMiniProgramLogin() {
    setStatusNote("");
    if (!requireAgreement()) return;
    // web-view 内没有 wx.login，必须跳原生小程序登录页
    setMpLoading(true);
    try {
      const ok = await redirectMiniProgram("/pages/login/login", "navigateTo");
      if (!ok) {
        const ok2 = await redirectMiniProgram("/pages/login/login", "reLaunch");
        if (!ok2) {
          setStatusNote("无法打开小程序登录页，请从微信小程序重新进入");
        }
      }
    } finally {
      setMpLoading(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch("/api/auth/session", { credentials: "include" });
        const j = (await r.json()) as { user?: { id: string } | null };
        if (!cancelled && j.user?.id) {
          await navigateByOnboarding(router);
          return;
        }
        /**
         * 小程序：仅首次进 /login 时跳原生登录页。
         * 勿每次挂载都 reLaunch（否则冷启动进业务页→无 cookie 瞬间→反复甩到登录）。
         * /login/mp 换票中勿打断。
         */
        const path = window.location.pathname;
        if (
          !cancelled &&
          detectMiniProgram() &&
          !path.startsWith("/login/mp") &&
          !sessionStorage.getItem("voiceila_mp_login_launched")
        ) {
          sessionStorage.setItem("voiceila_mp_login_launched", "1");
          redirectMiniProgram("/pages/login/login", "reLaunch");
        }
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
          void finishWechatLogin(sessionJ.user.id);
          return;
        }
      } catch {
        /* ignore */
      }

      if (!wechatPollState) return;
      try {
        const res = await fetch(`/api/auth/wechat/poll?state=${encodeURIComponent(wechatPollState)}`, {
          credentials: "include",
          cache: "no-store",
        });
        const j = (await res.json()) as {
          status?: string;
          userId?: string;
          message?: string;
        };
        if (j.status === "ok" && j.userId && wechatPollState) {
          try {
            const syncRes = await fetch("/api/auth/wechat/sync-session", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "include",
              cache: "no-store",
              body: JSON.stringify({ state: wechatPollState }),
            });
            if (!syncRes.ok) {
              /* 子窗口 Cookie 可能已写入，继续尝试 session 校验 */
              await fetch("/api/auth/session", { credentials: "include", cache: "no-store" });
            }
          } catch {
            /* ignore */
          }
          void finishWechatLogin(j.userId);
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
    const timer = setInterval(() => void tick(), 2000);
    return () => clearInterval(timer);
  }, [wechatPolling, wechatPollState, finishWechatLogin, handleWechatBridgeMessage]);

  const phoneOk = isValidCnMobile(phone);
  const codeOk = code.trim().length >= 4;
  const canSendCode = phoneOk && countdown === 0 && !loading;
  const canSubmitPhone = phoneOk && codeOk && !loading;

  function requireAgreement(): boolean {
    if (agreed) {
      setAgreementWarn("");
      return true;
    }
    setAgreementWarn(AGREEMENT_WARN_TEXT);
    setStatusNote("");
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

  async function parseJsonResponse<T>(res: Response): Promise<T | null> {
    const text = await res.text();
    if (!text.trim()) return null;
    try {
      return JSON.parse(text) as T;
    } catch {
      return null;
    }
  }

  async function handleSendCode() {
    if (!requireAgreement()) return;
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
      const j = await parseJsonResponse<{ ok?: boolean; message?: string }>(res);
      if (!j) {
        setStatusNote(res.ok ? "服务器响应异常，请稍后重试" : `获取失败（${res.status}）`);
        return;
      }
      if (!res.ok) {
        setStatusNote(j.message ?? `获取失败（${res.status}）`);
        return;
      }
      if (j.message) setStatusNote(j.message);
      setCountdown(59);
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
      const j = await parseJsonResponse<{ user?: { id: string; phone: string }; message?: string }>(res);
      if (!j) {
        setStatusNote(res.ok ? "服务器响应异常，请稍后重试" : `登录失败（${res.status}）`);
        return;
      }
      if (!res.ok) {
        setStatusNote(j.message ?? "登录失败");
        return;
      }
      if (!j.user?.id) {
        setStatusNote("登录失败：未返回用户信息");
        return;
      }
      persistSession(j.user.id, j.user.phone ?? normalizePhone(phone));
      await navigateByOnboarding(router);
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

  async function handleWechatInAppLogin() {
    setStatusNote("");
    if (!requireAgreement()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/auth/wechat/oauth-url");
      const j = (await res.json()) as {
        ok?: boolean;
        oauthUrl?: string;
        error?: string;
      };
      if (!res.ok || !j.ok || !j.oauthUrl) {
        setStatusNote(j.error ?? "无法打开微信登录");
        return;
      }
      window.location.href = j.oauthUrl;
    } catch (e) {
      setStatusNote(e instanceof Error ? e.message : "微信登录失败");
    } finally {
      setLoading(false);
    }
  }

  function renderAlternateLogin() {
    /* H5：仅微信内置浏览器显示微信登录；普通手机浏览器仅验证码 */
    if (isMobileH5) {
      if (isMiniProgram) {
        if (!mpConfigured) {
          return (
            <p className="login-msg login-msg--note" style={{ marginTop: 8 }}>
              请配置 WECHAT_MP_APP_ID、WECHAT_MP_APP_SECRET 后使用小程序登录。
            </p>
          );
        }
        return (
          <>
            <div className="login-divider">其他登录方式</div>
            <div className="login-wechat">
              <button
                type="button"
                title="微信一键登录"
                aria-label="微信一键登录"
                onClick={handleMiniProgramLogin}
                disabled={mpLoading}
                className="login-wechat__btn"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/login/wechat.png" alt="" width={28} height={28} />
              </button>
            </div>
          </>
        );
      }
      if (isWechatInApp) {
        return (
          <>
            <div className="login-divider">其他登录方式</div>
            <div className="login-wechat">
              <button
                type="button"
                title="微信登录"
                aria-label="微信登录"
                onClick={handleWechatInAppLogin}
                disabled={loading}
                className="login-wechat__btn"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/login/wechat.png" alt="" width={28} height={28} />
              </button>
            </div>
          </>
        );
      }
      return null;
    }

    /* PC：保持原逻辑（手机微信扫 PC 码） */
    if (isMiniProgram) {
      return (
        <div className="login-mp-block">
          <p>微信小程序登录</p>
          {mpConfigured ? (
            <button
              type="button"
              disabled={mpLoading}
              onClick={handleMiniProgramLogin}
              className="login-mp-btn"
            >
              {mpLoading ? "处理中…" : "微信一键登录"}
            </button>
          ) : (
            <p className="login-msg login-msg--note" style={{ marginTop: 8 }}>
              请配置 WECHAT_MP_APP_ID、WECHAT_MP_APP_SECRET 后使用小程序登录。
            </p>
          )}
        </div>
      );
    }
    if (isWechatInApp) {
      return (
        <p className="login-msg login-msg--note" style={{ marginTop: 8 }}>
          微信内请使用手机号登录，或点击右上角「在浏览器中打开」。
        </p>
      );
    }
    return (
      <>
        <div className="login-divider">其他登录方式</div>
        <div className="login-wechat">
          <button
            type="button"
            title="微信扫码登录"
            aria-label="微信扫码登录"
            onClick={handleOpenWechatScan}
            disabled={loading && !wechatPolling}
            className="login-wechat__btn"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/login/wechat.png" alt="" width={28} height={28} />
          </button>
        </div>
      </>
    );
  }

  return (
    <main
      className={`login-page login-page--with-nav${isMobileH5 ? " login-page--h5" : ""}`}
    >
      {!isMobileH5 ? <OfficialSiteNav variant="minimal" showMenu={false} rightAction="home" /> : null}
      <div className="login-page__bg" aria-hidden />
      <div className="login-page__inner">
        <aside className="login-page__hero" aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/login/hero.png" alt="" className="login-page__hero-img" />
        </aside>

        <div className="login-page__main">
          <div className="login-card">
            <header className="login-card__brand">
              <Link href="/" className="login-card__brand-link">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/login/logo.png" alt="" className="login-card__logo" width={56} height={56} />
                <div>
                  <h1 className="login-card__title">Voiceila</h1>
                  {!isMobileH5 ? (
                    <p className="login-card__subtitle">验证手机号即可登录</p>
                  ) : null}
                </div>
              </Link>
            </header>

            <div className="login-field">
              <label className="login-field__label" htmlFor="login-phone">
                手机号
              </label>
              <div className="login-input-wrap">
                <IconPhone />
                <input
                  id="login-phone"
                  className="login-input-wrap__input"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={11}
                  placeholder="请输入手机号"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
                />
              </div>
            </div>

            <div className="login-field">
              <label className="login-field__label" htmlFor="login-code">
                验证码
              </label>
              <div className="login-input-wrap login-input-wrap--code">
                <IconMessage />
                <input
                  id="login-code"
                  className="login-input-wrap__input"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={SMS_CODE_LENGTH}
                  placeholder="6 位验证码"
                  value={code}
                  onChange={(e) => setCode(normalizeSmsCodeInput(e.target.value))}
                />
                <button
                  type="button"
                  disabled={!canSendCode}
                  onClick={handleSendCode}
                  className={`login-code-btn${countdown > 0 ? " login-code-btn--counting" : ""}`}
                >
                  {countdown > 0 ? `${countdown}s` : "获取验证码"}
                </button>
              </div>
            </div>

            <label className="login-agree">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  if (e.target.checked) setAgreementWarn("");
                }}
              />
              <span>
                已阅读并同意
                <Link href="/terms" target="_blank">
                  《用户协议》
                </Link>
                和
                <Link href="/privacy" target="_blank">
                  《隐私政策》
                </Link>
              </span>
            </label>

            <button
              type="button"
              disabled={!canSubmitPhone}
              onClick={handlePhoneLogin}
              className="login-submit"
            >
              {loading && !wechatPolling ? "登录中…" : "登录/注册"}
            </button>

            {renderAlternateLogin()}

            {agreementWarn ? (
              <p className="login-msg login-msg--error">{agreementWarn}</p>
            ) : null}
            {!agreementWarn && statusNote ? (
              <p className="login-msg login-msg--note">{statusNote}</p>
            ) : null}
          </div>
        </div>
      </div>

      {!isMobileH5 ? (
        <footer className="login-footer">
          ©2026-现在 zhihongxuan.com 版权所有 沪ICP备2026020917号
        </footer>
      ) : null}
    </main>
  );
}
