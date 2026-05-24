"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { encodeRedirectUriForWxLogin } from "@/lib/auth/wechat-redirect";

const WX_LOGIN_SCRIPT = "https://res.wx.qq.com/connect/zh_CN/htmledition/js/wxLogin.js";
const CONTAINER_ID = "wechat-scan-container";
const STORAGE_KEY = "voiceila_wechat_scan";

type ScanConfig = {
  state: string;
  appId: string;
  redirectUri: string;
};

declare global {
  interface Window {
    WxLogin?: new (opts: {
      self_redirect?: boolean;
      id: string;
      appid: string;
      scope: string;
      redirect_uri: string;
      state: string;
      style?: string;
    }) => void;
  }
}

function loadWxLoginScript(): Promise<void> {
  if (window.WxLogin) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${WX_LOGIN_SCRIPT}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("微信登录脚本加载失败")));
      return;
    }
    const script = document.createElement("script");
    script.src = WX_LOGIN_SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("微信登录脚本加载失败"));
    document.body.appendChild(script);
  });
}

function readScanConfig(state: string): ScanConfig | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as ScanConfig;
    if (j.state !== state || !j.appId || !j.redirectUri) return null;
    return j;
  } catch {
    return null;
  }
}

export function WechatScanPage() {
  const searchParams = useSearchParams();
  const state = searchParams.get("state")?.trim() ?? "";
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!state) {
      setError("缺少登录参数，请关闭本页回到登录页重试");
      setLoading(false);
      return;
    }

    const cfg = readScanConfig(state);
    if (!cfg) {
      setError("登录会话已失效，请关闭本页回到登录页重新点击微信图标");
      setLoading(false);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        await loadWxLoginScript();
        if (cancelled || !window.WxLogin) return;
        const host = document.getElementById(CONTAINER_ID);
        if (!host) return;
        host.innerHTML = "";
        new window.WxLogin({
          self_redirect: false,
          id: CONTAINER_ID,
          appid: cfg.appId,
          scope: "snsapi_login",
          redirect_uri: encodeRedirectUriForWxLogin(cfg.redirectUri),
          state: cfg.state,
          style: "black",
        });
        setLoading(false);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "二维码加载失败");
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [state]);

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        background: "#f8fafc",
        padding: 24,
      }}
    >
      <p style={{ marginBottom: 16, fontSize: 16, color: "#374151" }}>微信扫码登录</p>
      {loading ? <p style={{ fontSize: 14, color: "#6b7280" }}>正在加载二维码…</p> : null}
      {error ? (
        <p style={{ maxWidth: 320, textAlign: "center", fontSize: 14, color: "#dc2626" }}>{error}</p>
      ) : (
        <div id={CONTAINER_ID} style={{ minHeight: 400, minWidth: 300 }} />
      )}
      <p style={{ marginTop: 24, fontSize: 12, color: "#9ca3af" }}>扫码成功后本页将自动关闭</p>
    </main>
  );
}
