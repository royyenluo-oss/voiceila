/** 微信扫码回调页 → 登录页 opener 的 postMessage 类型 */
export const WECHAT_LOGIN_MESSAGE_TYPE = "VOICEILA_WECHAT_LOGIN" as const;

export type WechatLoginMessage =
  | { type: typeof WECHAT_LOGIN_MESSAGE_TYPE; status: "ok"; userId: string }
  | { type: typeof WECHAT_LOGIN_MESSAGE_TYPE; status: "error"; message: string };

export function isWechatLoginMessage(data: unknown): data is WechatLoginMessage {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  if (d.type !== WECHAT_LOGIN_MESSAGE_TYPE) return false;
  if (d.status === "ok") return typeof d.userId === "string" && d.userId.length > 0;
  if (d.status === "error") return typeof d.message === "string";
  return false;
}
