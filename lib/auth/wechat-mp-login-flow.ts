import type { Pool } from "pg";
import type { WechatMpConfig } from "@/lib/auth/wechat-miniprogram";
import { code2Session } from "@/lib/auth/wechat-miniprogram";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";
import { resolveWechatUserId } from "@/lib/auth/wechat-user";
import { ensureMerchantContextForLogin, incrementMerchantLogin } from "@/lib/merchant/ensure";

export type WechatMpLoginResult = {
  userId: string;
  requirePhoneBind: boolean;
};

/** wx.login code → 用户 ID（小程序登录共用逻辑） */
export async function performWechatMpLogin(
  pool: Pool,
  cfg: WechatMpConfig,
  jsCode: string
): Promise<WechatMpLoginResult> {
  const wx = await code2Session(cfg, jsCode);
  const { userId, isReturningMerchant } = await resolveWechatUserId(
    pool,
    wx.openid,
    "小程序用户",
    wx.unionid
  );

  if (isReturningMerchant) {
    try {
      await ensureMerchantContextForLogin(pool, userId);
      await incrementMerchantLogin(pool, userId);
    } catch {
      /* ignore */
    }
  }

  const boundPhone = await getBoundPhoneForUser(pool, userId);
  return { userId, requirePhoneBind: !boundPhone };
}
