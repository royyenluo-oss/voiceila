import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { resolveAssistantScripts } from "@/lib/merchant/resolve-assistant-scripts";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  const scripts = await resolveAssistantScripts(pool, merchant?.id ?? null);

  return jsonOk({ scripts });
}
