import { jsonOk } from "@/lib/api/json-error";
import { isWechatMpConfigured } from "@/lib/auth/wechat-miniprogram";

/** 前端检测小程序/微信内登录能力是否已配置 */
export async function GET() {
  return jsonOk({
    mpConfigured: isWechatMpConfigured(),
    /** 预留：H5 在微信内可走公众号 OAuth（需 WECHAT_OPEN_*） */
    openConfigured: Boolean(process.env.WECHAT_OPEN_APP_ID?.trim() && process.env.WECHAT_OPEN_APP_SECRET?.trim()),
  });
}
