import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { resolveEffectiveTts } from "@/lib/ai/resolve-config";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { invokeTts } from "@/lib/ai/tts-client";

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: { text?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const text = String(body.text ?? "").trim();
  if (!text) return jsonErr("缺少 text");

  const pool = getPool();
  const merchant = await getMerchantByOwner(pool, userId);
  const tts = await resolveEffectiveTts(pool, merchant?.id ?? null);
  if (!tts) return jsonErr("未配置语音合成引擎，请在 AI 设置中添加并启用", 503);

  try {
    const out = await invokeTts(tts, { text, cuid: merchant?.id ?? userId });
    const audioBase64 = out.audio.toString("base64");
    return jsonOk({ audioBase64, contentType: out.contentType });
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "语音合成失败", 502);
  }
}
