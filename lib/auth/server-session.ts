import { cookies } from "next/headers";
import { parseMerchantSessionToken } from "@/lib/auth/merchant-session-token";

/** Server Component / RSC 读取商户会话 */
export async function getServerSessionUserId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("voiceila_user_id")?.value ?? "";
  if (!token.trim()) return null;
  const parsed = await parseMerchantSessionToken(token);
  return parsed?.userId ?? null;
}
