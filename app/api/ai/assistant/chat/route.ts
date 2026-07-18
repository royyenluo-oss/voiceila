import { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertUserOwnsStore } from "@/lib/auth/store-access";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { invokeLlmWithFailover } from "@/lib/ai/engine-failover";
import { Deadline } from "@/lib/platform/deadline";
import { enforcePaidServiceGate } from "@/lib/ai/cost-gate";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { buildDataReplyFromMessage, fetchAssistantDataSnapshot } from "@/lib/merchant/assistant-data";

type ChatMsg = { role: "user" | "assistant"; content: string };

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) return jsonErr("未登录", 401);

  let body: { message?: string; quickAction?: string; history?: ChatMsg[]; storeId?: string };
  try {
    body = await req.json();
  } catch {
    return jsonErr("无效 JSON");
  }

  const storeId = String(body.storeId ?? "").trim();
  if (!storeId) return jsonErr("请先选择门店", 400);

  const quickAction = String(body.quickAction ?? "").trim();
  const message = String(body.message ?? quickAction).trim();
  if (!message) return jsonErr("请输入问题");

  const pool = getPool();
  try {
    await assertUserOwnsStore(pool, userId, storeId);
  } catch {
    return jsonErr("无权访问该门店", 403);
  }

  const chatGate = await enforcePaidServiceGate({ req, userId, service: "assistant-chat" });
  if (chatGate) return chatGate;

  const merchant = await getMerchantByOwner(pool, userId);
  const snapshot = await fetchAssistantDataSnapshot(pool, userId, storeId);

  const dataReply = buildDataReplyFromMessage(message, quickAction, snapshot);
  if (dataReply) {
    return jsonOk({ reply: dataReply, source: "data" });
  }

  const history = Array.isArray(body.history) ? body.history.slice(-8) : [];
  const historyText = history
    .map((m) => `${m.role === "user" ? "用户" : "助手"}：${m.content}`)
    .join("\n");

  const system =
    "你是 Voiceila 进销存 AI 助手。用简洁中文回答，优先使用下方「门店实时数据」，不要编造数字。\n" +
    `门店数据：今日销售 ¥${snapshot.todaySalesSum.toFixed(2)}（${snapshot.todaySalesQty}件）；` +
    `近30天销售 ¥${snapshot.salesSum.toFixed(2)}（${snapshot.salesCount}笔）；` +
    `会员 ${snapshot.memberTotal} 人（新增 ${snapshot.memberNew}）；` +
    `库存 ${snapshot.invQty} 件，缺货 SKU ${snapshot.lowStockCount} 个；` +
    `热销「${snapshot.topProduct}」${snapshot.topProductQty} 件。`;

  const user =
    (historyText ? `对话历史：\n${historyText}\n\n` : "") + `用户问题：${message}`;

  try {
    const llmOut = await invokeLlmWithFailover(pool, merchant?.id ?? null, () => ({ system, user }), Deadline.after(45_000));
    return jsonOk({ reply: llmOut.result.trim(), source: "llm" });
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "AI 对话失败", 502);
  }
}
