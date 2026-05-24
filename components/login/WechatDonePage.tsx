"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { WECHAT_LOGIN_MESSAGE_TYPE } from "@/lib/auth/wechat-login-message";
import {
  tryCloseWechatScanTab,
  writeWechatLoginBridge,
} from "@/lib/auth/wechat-login-bridge";

export function WechatDonePage() {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get("error");
  const [hint, setHint] = useState("正在完成登录…");

  useEffect(() => {
    if (errorParam) {
      const msg = decodeURIComponent(errorParam);
      writeWechatLoginBridge({
        type: WECHAT_LOGIN_MESSAGE_TYPE,
        status: "error",
        message: msg,
      });
      setHint(msg);
      window.setTimeout(() => tryCloseWechatScanTab(), 800);
      return;
    }

    let cancelled = false;
    void (async () => {
      for (let i = 0; i < 12 && !cancelled; i++) {
        try {
          const res = await fetch("/api/auth/session", { credentials: "include", cache: "no-store" });
          const j = (await res.json()) as { user?: { id: string } | null };
          if (j.user?.id) {
            writeWechatLoginBridge({
              type: WECHAT_LOGIN_MESSAGE_TYPE,
              status: "ok",
              userId: j.user.id,
            });
            setHint("登录成功，正在关闭窗口…");
            tryCloseWechatScanTab();
            return;
          }
        } catch {
          /* retry */
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      if (!cancelled) {
        setHint("登录状态同步较慢，请手动关闭本页；原登录页将自动跳转");
        tryCloseWechatScanTab();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [errorParam]);

  return (
    <main
      style={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        fontFamily: "system-ui, sans-serif",
        textAlign: "center",
      }}
    >
      <p style={{ fontSize: 15, color: "#374151" }}>{hint}</p>
    </main>
  );
}
