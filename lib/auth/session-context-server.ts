import { getPool } from "@/lib/db/pool";
import { getUserRoleContext, seedMerchantRoles } from "@/lib/auth/rbac";
import { OWNER_DEFAULT_PERMISSIONS } from "@/lib/auth/menu-permissions";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";
import { getWechatAccountLabel, getWechatOpenidForUser } from "@/lib/auth/wechat-user";
import {
  getMerchantForUser,
  getMerchantProfileMissing,
  isMerchantOnboardingComplete,
} from "@/lib/merchant/ensure";
import type { MerchantProfileField } from "@/lib/merchant/ensure";
import { getServerSessionUserId } from "@/lib/auth/server-session";

export type MerchantSessionSnapshot = {
  portal: "merchant";
  roleName: string;
  roleKey: string | null;
  permissions: string[];
  profileComplete: boolean;
  profileMissing: MerchantProfileField[];
  phoneBound: boolean;
  boundPhone: string | null;
  wechatAccountLabel: string | null;
  requirePhoneBind: boolean;
  blocked: boolean;
  merchant: {
    shop_name?: string;
    contact_name?: string;
    contact_phone?: string;
    address?: string;
  } | null;
};

export async function buildMerchantSessionSnapshot(userId: string): Promise<MerchantSessionSnapshot> {
  const pool = getPool();
  const merchant = await getMerchantForUser(pool, userId);

  if (merchant?.status === "disabled") {
    return {
      portal: "merchant",
      roleName: "商户用户",
      roleKey: null,
      permissions: [],
      profileComplete: false,
      profileMissing: [],
      phoneBound: false,
      boundPhone: null,
      wechatAccountLabel: null,
      requirePhoneBind: false,
      blocked: true,
      merchant: null,
    };
  }

  let roleCtx = await getUserRoleContext(pool, userId);
  if (!roleCtx && merchant) {
    await seedMerchantRoles(pool, merchant.id, userId);
    roleCtx = await getUserRoleContext(pool, userId);
  }

  let permissions = roleCtx?.permissions ?? [];
  if (!permissions.length && merchant) {
    permissions = [...OWNER_DEFAULT_PERMISSIONS];
    if (!roleCtx) {
      roleCtx = {
        merchantId: merchant.id,
        roleId: "",
        roleName: "商户老板",
        roleKey: "owner",
        permissions,
      };
    }
  }

  const boundPhone = await getBoundPhoneForUser(pool, userId);
  const wechatOpenid = await getWechatOpenidForUser(pool, userId);
  const wechatAccountLabel = await getWechatAccountLabel(pool, userId);
  const isStaffMember = Boolean(roleCtx && roleCtx.roleKey !== "owner");
  const profileMissing = merchant ? getMerchantProfileMissing(merchant) : (["shop_name", "contact_name", "contact_phone", "address"] as MerchantProfileField[]);

  return {
    portal: "merchant",
    roleName: roleCtx?.roleName ?? (merchant ? "商户老板" : "商户用户"),
    roleKey: roleCtx?.roleKey ?? null,
    permissions,
    profileComplete: isStaffMember ? true : merchant ? isMerchantOnboardingComplete(merchant) : false,
    profileMissing,
    phoneBound: Boolean(boundPhone),
    boundPhone: boundPhone ?? null,
    wechatAccountLabel: wechatAccountLabel ?? null,
    requirePhoneBind: Boolean(wechatOpenid) && !boundPhone,
    blocked: false,
    merchant: merchant
      ? {
          shop_name: merchant.shop_name ?? undefined,
          contact_name: merchant.contact_name ?? undefined,
          contact_phone: merchant.contact_phone ?? undefined,
          address: merchant.address ?? undefined,
        }
      : null,
  };
}

export async function getServerMerchantSessionSnapshot(): Promise<MerchantSessionSnapshot | null> {
  const userId = await getServerSessionUserId();
  if (!userId) return null;
  return buildMerchantSessionSnapshot(userId);
}
