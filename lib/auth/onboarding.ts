import type { Pool } from "pg";
import { normalizePhone } from "@/lib/auth/phone-utils";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";
import { getAccessibleStoreIds } from "@/lib/auth/store-access";
import { getWechatOpenidForUser } from "@/lib/auth/wechat-user";
import {
  getMerchantByOwner,
  isMerchantOnboardingComplete,
  isMerchantProfileComplete,
  userHasMerchantMembership,
  type MerchantRow,
} from "@/lib/merchant/ensure";

export type OnboardingStep = "bind-phone" | "invite-choice" | "register" | "store-select" | "dashboard";

export type PendingStaffInvite = {
  id: string;
  merchantId: string;
  shopName: string;
  roleName: string;
  inviterName: string;
  storePreview: { id: string; name: string; address: string | null }[];
};

export type OnboardingState = {
  step: OnboardingStep;
  pendingInvites: PendingStaffInvite[];
  isStaff: boolean;
  isOwner: boolean;
  merchant: MerchantRow | null;
  storeCount: number;
};

type MerchantRowExt = MerchantRow & { onboarding_completed?: boolean; industry?: string | null };

export async function listPendingStaffInvites(pool: Pool, phone: string): Promise<PendingStaffInvite[]> {
  const p = normalizePhone(phone);
  if (!p) return [];
  try {
    const r = await pool.query<{
      id: string;
      merchant_id: string;
      role_name: string;
      shop_name: string;
      contact_name: string | null;
    }>(
      `SELECT i.id, i.merchant_id, i.role_name, m.shop_name, m.contact_name
       FROM merchant_staff_invites i
       JOIN merchants m ON m.id = i.merchant_id
       WHERE i.phone = $1
       ORDER BY i.created_at`,
      [p]
    );
    const out: PendingStaffInvite[] = [];
    for (const row of r.rows) {
      const storesR = await pool.query<{ id: string; name: string; address: string | null }>(
        `SELECT id, name, address FROM stores WHERE owner_user_id = (
           SELECT owner_user_id FROM merchants WHERE id = $1::uuid
         ) ORDER BY created_at`,
        [row.merchant_id]
      );
      out.push({
        id: row.id,
        merchantId: row.merchant_id,
        shopName: row.shop_name?.trim() || "邀请店铺",
        roleName: row.role_name,
        inviterName: row.contact_name?.trim() || row.role_name || "店铺管理员",
        storePreview: storesR.rows,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function userIsStaffOnly(pool: Pool, userId: string): Promise<boolean> {
  const owned = await getMerchantByOwner(pool, userId);
  if (owned) return false;
  const r = await pool.query(`SELECT 1 FROM merchant_user_roles WHERE user_id = $1::uuid LIMIT 1`, [userId]);
  return (r.rowCount ?? 0) > 0;
}

export async function resolveOnboardingState(pool: Pool, userId: string): Promise<OnboardingState> {
  const wechatOpenid = await getWechatOpenidForUser(pool, userId);
  const boundPhone = await getBoundPhoneForUser(pool, userId);
  if (wechatOpenid && !boundPhone) {
    return { step: "bind-phone", pendingInvites: [], isStaff: false, isOwner: false, merchant: null, storeCount: 0 };
  }

  const phone =
    boundPhone ||
    (
      await pool.query<{ phone: string }>(`SELECT phone FROM phone_accounts WHERE id = $1::uuid LIMIT 1`, [userId])
    ).rows[0]?.phone ||
    "";

  const pendingInvites = phone ? await listPendingStaffInvites(pool, phone) : [];
  const isStaff = await userIsStaffOnly(pool, userId);
  const ownerMerchant = (await getMerchantByOwner(pool, userId)) as MerchantRowExt | null;
  const isOwner = Boolean(ownerMerchant);
  const storeIds = await getAccessibleStoreIds(pool, userId);
  const storeCount = storeIds.length;

  if (isStaff) {
    const step: OnboardingStep = storeCount === 0 ? "register" : "dashboard";
    return {
      step,
      pendingInvites: [],
      isStaff: true,
      isOwner: false,
      merchant: await getMerchantForUserSafe(pool, userId),
      storeCount,
    };
  }

  if (pendingInvites.length > 0 && !isStaff) {
    return {
      step: "invite-choice",
      pendingInvites,
      isStaff: false,
      isOwner: Boolean(ownerMerchant),
      merchant: ownerMerchant,
      storeCount,
    };
  }

  if (ownerMerchant) {
    const completed = isMerchantOnboardingComplete(ownerMerchant);
    if (completed) {
      return {
        step: storeCount > 0 ? "dashboard" : "register",
        pendingInvites: [],
        isStaff: false,
        isOwner: true,
        merchant: ownerMerchant,
        storeCount,
      };
    }
    return {
      step: "register",
      pendingInvites: [],
      isStaff: false,
      isOwner: true,
      merchant: ownerMerchant,
      storeCount,
    };
  }

  if (await userHasMerchantMembership(pool, userId)) {
    const step: OnboardingStep = storeCount === 0 ? "register" : "dashboard";
    return {
      step,
      pendingInvites: [],
      isStaff: true,
      isOwner: false,
      merchant: await getMerchantForUserSafe(pool, userId),
      storeCount,
    };
  }

  return {
    step: "register",
    pendingInvites: [],
    isStaff: false,
    isOwner: false,
    merchant: null,
    storeCount: 0,
  };
}

async function getMerchantForUserSafe(pool: Pool, userId: string): Promise<MerchantRow | null> {
  const { getMerchantForUser } = await import("@/lib/merchant/ensure");
  return getMerchantForUser(pool, userId);
}

export function onboardingPath(step: OnboardingStep): string {
  switch (step) {
    case "bind-phone":
      return "/bind-phone";
    case "invite-choice":
      return "/onboarding/invite";
    case "register":
      return "/onboarding/register";
    case "store-select":
      return "/store-select";
    case "dashboard":
      return "/dashboard";
    default:
      return "/store-select";
  }
}

/** 登录后落地页：多店且未选店时先进 /store-select */
export function resolvePostLoginPath(state: OnboardingState, hasStoreCookie = false): string {
  if (state.step !== "dashboard") return onboardingPath(state.step);
  if (state.storeCount > 1 && !hasStoreCookie) return "/store-select";
  return state.storeCount === 0 ? "/onboarding/register" : "/dashboard";
}
