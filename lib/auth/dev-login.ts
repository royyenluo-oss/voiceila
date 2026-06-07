/** 是否允许 POST /api/auth/session 的 wechat_scan 开发登录（须显式 VOICEILA_ALLOW_DEV_LOGIN=1） */
export function isDevWechatScanLoginEnabled(): boolean {
  return process.env.VOICEILA_ALLOW_DEV_LOGIN === "1";
}
