import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { StoreSelectClient } from "@/components/store-select/StoreSelectClient";
import { getBoundPhoneForUser } from "@/lib/auth/phone-binding";
import { resolveOnboardingState, resolvePostLoginPath } from "@/lib/auth/onboarding";
import { getWechatOpenidForUser } from "@/lib/auth/wechat-user";
import { getServerSessionUserId } from "@/lib/auth/server-session";
import { getAccessibleStoreIds } from "@/lib/auth/store-access";
import { getPool } from "@/lib/db/pool";
import { STORE_COOKIE_KEY } from "@/lib/store-session";

/** 服务端加载门店，避免小程序 web-view 内 client fetch 挂起 */
export default async function StoreSelectPage() {
  const userId = await getServerSessionUserId();
  if (!userId) redirect("/login");

  const pool = getPool();

  const openid = await getWechatOpenidForUser(pool, userId);
  const boundPhone = await getBoundPhoneForUser(pool, userId);
  if (openid && !boundPhone) redirect("/bind-phone");

  const state = await resolveOnboardingState(pool, userId);
  const cookieStore = await cookies();
  const hasStoreCookie = Boolean(cookieStore.get(STORE_COOKIE_KEY)?.value?.trim());
  const targetPath = resolvePostLoginPath(state, hasStoreCookie);

  if (state.step !== "dashboard" && state.step !== "store-select") {
    redirect(targetPath);
  }
  if (targetPath !== "/store-select") {
    redirect(targetPath);
  }

  const ids = await getAccessibleStoreIds(pool, userId);
  if (!ids.length) redirect("/onboarding/register");

  const r = await pool.query<{ id: string; name: string; address: string | null; contact: string | null }>(
    `SELECT id, name, address, contact FROM stores WHERE id = ANY($1::uuid[]) ORDER BY created_at`,
    [ids]
  );

  if (r.rows.length === 1) {
    cookieStore.set(STORE_COOKIE_KEY, r.rows[0].id, {
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
      sameSite: "lax",
    });
    redirect("/dashboard");
  }

  return <StoreSelectClient stores={r.rows} />;
}
