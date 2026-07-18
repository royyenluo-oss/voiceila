import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { Deadline } from "@/lib/platform/deadline";
import { enforcePaidServiceGate } from "@/lib/ai/cost-gate";
import { invokeLlmWithFailover } from "@/lib/ai/engine-failover";
import {
  MIGRATE_INVENTORY_TABLE_SYSTEM,
  MIGRATE_MEMBER_TABLE_SYSTEM,
  MIGRATE_ORDER_TABLE_SYSTEM,
} from "@/lib/migrate-qwen-prompts";
import { parseMigrateLlmJson } from "@/lib/migrate-llm-rows";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ ok: false, error: "未登录" }, { status: 401 });
  }
  let body: { text?: string; dataKind?: string };
  try {
    body = (await req.json()) as { text?: string; dataKind?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "JSON 无效" }, { status: 400 });
  }
  const text = String(body.text ?? "").trim();
  const dataKind = body.dataKind as "inventory" | "order" | "member";
  if (!text) {
    return NextResponse.json({ ok: false, error: "text 不能为空" }, { status: 400 });
  }
  if (!["inventory", "order", "member"].includes(dataKind)) {
    return NextResponse.json({ ok: false, error: "dataKind 无效" }, { status: 400 });
  }
  const gate = await enforcePaidServiceGate({ req, userId, service: "migrate-parse" });
  if (gate) return gate;
  const system =
    dataKind === "inventory"
      ? MIGRATE_INVENTORY_TABLE_SYSTEM
      : dataKind === "member"
        ? MIGRATE_MEMBER_TABLE_SYSTEM
        : MIGRATE_ORDER_TABLE_SYSTEM;
  try {
    const pool = getPool();
    const merchant = userId ? await getMerchantByOwner(pool, userId) : null;
    const merchantId = merchant?.id ?? null;
    const llmOut = await invokeLlmWithFailover(
      pool,
      merchantId,
      (provider) => ({
        system,
        user: `以下为单据/表格 OCR 文本，请解析为 JSON：\n\n${text.slice(0, 48_000)}`,
      }),
      Deadline.after(100_000),
    );
    const raw = llmOut.result;
    const parsed = parseMigrateLlmJson(dataKind, raw);
    if (parsed.kind === "inventory") return NextResponse.json({ ok: true, kind: "inventory", rows: parsed.rows });
    if (parsed.kind === "member") return NextResponse.json({ ok: true, kind: "member", rows: parsed.rows });
    return NextResponse.json({ ok: true, kind: "order", rows: parsed.rows });
  } catch (e) {
    const message = e instanceof Error ? e.message : "解析失败";
    const aborted = e instanceof Error && /aborted|timeout/i.test(e.message);
    return NextResponse.json(
      { ok: false, error: `${message}。可在【系统设置 → AI 设置】切换引擎后重试` },
      { status: aborted ? 504 : 500 }
    );
  }
}
