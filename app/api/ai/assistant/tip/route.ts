import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { resolveAssistantScripts } from "@/lib/merchant/resolve-assistant-scripts";
import { fetchAssistantDataSnapshot } from "@/lib/merchant/assistant-data";
import { fillAssistantTemplate } from "@/lib/merchant/assistant-defaults";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  const storeId = req.nextUrl.searchParams.get("storeId")?.trim() ?? "";
  if (!storeId) return jsonErr("缺少 storeId", 400);

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch {
    return jsonErr("无权访问该门店", 403);
  }

  const merchant = await getMerchantByOwner(pool, userId);
  const scripts = await resolveAssistantScripts(pool, merchant?.id ?? null);
  const data = await fetchAssistantDataSnapshot(pool, userId, storeId);

  const templates = scripts.businessTipTemplates;
  if (!templates.length) return jsonOk({ tip: "" });

  const template = templates[Math.floor(Math.random() * templates.length)]!;
  const tip = fillAssistantTemplate(template, data);

  return jsonOk({ tip, data });
}
