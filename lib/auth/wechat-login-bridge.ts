import { WECHAT_LOGIN_MESSAGE_TYPE, type WechatLoginMessage } from "@/lib/auth/wechat-login-message";

/** 扫码标签页 → 登录页：localStorage 同步（opener 失效时仍可用） */
export const WECHAT_LOGIN_BRIDGE_KEY = "voiceila_wechat_result";

export const WECHAT_LOGIN_CHANNEL = "voiceila_wechat_login";

export function writeWechatLoginBridge(msg: WechatLoginMessage) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      WECHAT_LOGIN_BRIDGE_KEY,
      JSON.stringify({ ...msg, at: Date.now() })
    );
  } catch {
    /* ignore */
  }
  try {
    const ch = new BroadcastChannel(WECHAT_LOGIN_CHANNEL);
    ch.postMessage(msg);
    ch.close();
  } catch {
    /* ignore */
  }
  try {
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage(msg, window.location.origin);
    }
  } catch {
    /* ignore */
  }
}

export function readWechatLoginBridge(): WechatLoginMessage | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(WECHAT_LOGIN_BRIDGE_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as WechatLoginMessage & { at?: number };
    if (j.type !== WECHAT_LOGIN_MESSAGE_TYPE) return null;
    if (j.status === "ok" && typeof j.userId === "string") return j;
    if (j.status === "error" && typeof j.message === "string") return j;
    return null;
  } catch {
    return null;
  }
}

export function clearWechatLoginBridge() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(WECHAT_LOGIN_BRIDGE_KEY);
  } catch {
    /* ignore */
  }
}

export function tryCloseWechatScanTab() {
  if (typeof window === "undefined") return;
  const attempt = () => {
    try {
      window.close();
    } catch {
      /* ignore */
    }
  };
  attempt();
  window.setTimeout(attempt, 120);
  window.setTimeout(attempt, 480);
  window.setTimeout(attempt, 1200);
}
