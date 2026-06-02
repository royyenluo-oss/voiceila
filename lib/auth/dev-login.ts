/** 是否允许 POST /api/auth/session 的 wechat_scan 开发登录（生产必须关闭） */
export function isDevWechatScanLoginEnabled(): boolean {
  if (process.env.VOICEILA_ALLOW_DEV_LOGIN === "1") return true;
  return process.env.NODE_ENV !== "production";
}
