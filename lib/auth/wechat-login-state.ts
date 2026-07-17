/** 内存态扫码登录 state（本地开发；生产建议 Redis） */

export type WechatLoginMode = "qr" | "inapp";

type Entry = {
  status: "pending" | "ok" | "error";
  userId?: string;
  message?: string;
  createdAt: number;
  mode: WechatLoginMode;
};

const store = new Map<string, Entry>();
const TTL_MS = 5 * 60 * 1000;

function prune() {
  const now = Date.now();
  for (const [k, v] of store) {
    if (now - v.createdAt > TTL_MS) store.delete(k);
  }
}

export function wechatStateCreate(state: string, mode: WechatLoginMode = "qr") {
  prune();
  store.set(state, { status: "pending", createdAt: Date.now(), mode });
}

export function wechatStateComplete(state: string, userId: string) {
  const e = store.get(state);
  if (e) store.set(state, { ...e, status: "ok", userId });
}

export function wechatStateFail(state: string, message: string) {
  const e = store.get(state);
  if (e) store.set(state, { ...e, status: "error", message });
}

export function wechatStatePoll(state: string): Entry | null {
  prune();
  return store.get(state) ?? null;
}
