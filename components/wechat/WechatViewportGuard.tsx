"use client";

import { useEffect } from "react";
import { isWechatBrowser } from "@/lib/merchant/is-wechat-browser";

/** 锁定微信内置浏览器标准字号，避免底部出现 +/- 页面缩放条 */
function lockWechatFontSize() {
  const w = window as Window & {
    WeixinJSBridge?: {
      invoke: (api: string, opts: Record<string, unknown>) => void;
      on: (event: string, cb: () => void) => void;
    };
  };
  const bridge = w.WeixinJSBridge;
  if (!bridge?.invoke) return;

  const apply = () => {
    try {
      bridge.invoke("setFontSizeCallback", { fontSize: 0 });
      bridge.on("menu:setfont", () => {
        bridge.invoke("setFontSizeCallback", { fontSize: 0 });
      });
    } catch {
      /* ignore */
    }
  };
  apply();
}

/** 防止双指/双击意外放大后触发微信缩放工具栏 */
function preventAccidentalZoom() {
  const onGesture = (e: Event) => e.preventDefault();

  let lastTouchEnd = 0;
  const onTouchEnd = (e: TouchEvent) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) {
      e.preventDefault();
    }
    lastTouchEnd = now;
  };

  document.addEventListener("gesturestart", onGesture, { passive: false });
  document.addEventListener("gesturechange", onGesture, { passive: false });
  document.addEventListener("gestureend", onGesture, { passive: false });
  document.addEventListener("touchend", onTouchEnd, { passive: false });

  return () => {
    document.removeEventListener("gesturestart", onGesture);
    document.removeEventListener("gesturechange", onGesture);
    document.removeEventListener("gestureend", onGesture);
    document.removeEventListener("touchend", onTouchEnd);
  };
}

/**
 * 微信 H5：固定 viewport 缩放 + 锁定字号，减少底部 +/- 缩放条遮挡底栏。
 */
export function WechatViewportGuard() {
  useEffect(() => {
    if (!isWechatBrowser()) return;

    const runBridge = () => lockWechatFontSize();
    if ((window as Window & { WeixinJSBridge?: unknown }).WeixinJSBridge) {
      runBridge();
    } else {
      document.addEventListener("WeixinJSBridgeReady", runBridge, { once: true });
    }

    const cleanupZoom = preventAccidentalZoom();

    return () => {
      document.removeEventListener("WeixinJSBridgeReady", runBridge);
      cleanupZoom();
    };
  }, []);

  return null;
}
