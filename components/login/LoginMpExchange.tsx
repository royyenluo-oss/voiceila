"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { navigateByOnboarding } from "@/lib/auth/onboarding-nav";
import { wechatMpLogin } from "@/lib/auth/wechat-mp-client";
import { mpHardNavigate } from "@/lib/miniprogram-bridge";

/** 小程序 web-view 内用 wx.login code 换 H5 会话（Cookie 写在本页上下文） */
export function LoginMpExchange() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [error, setError] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const code = searchParams.get("code")?.trim();
    if (!code) {
      setError("缺少登录凭证，请返回小程序重新登录");
      return;
    }

    void (async () => {
      try {
        const loginRes = await wechatMpLogin(code);
        if (loginRes.requirePhoneBind) {
          mpHardNavigate("/bind-phone");
          return;
        }
        await navigateByOnboarding(router);
      } catch (e) {
        setError(e instanceof Error ? e.message : "登录失败");
      }
    })();
  }, [router, searchParams]);

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-slate-50 px-6">
      {error ? (
        <p className="text-center text-sm text-red-600">{error}</p>
      ) : (
        <p className="text-sm text-gray-500">正在登录，请稍候…</p>
      )}
    </main>
  );
}
