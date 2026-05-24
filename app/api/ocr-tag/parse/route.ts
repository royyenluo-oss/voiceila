import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { isLoggedIn, getSessionUserId } from "@/lib/auth/session-user";
import { resolveEffectiveEngines } from "@/lib/ai/resolve-config";
import { invokeLlm } from "@/lib/ai/unified-client";
import { mergeOcrTagResult } from "@/lib/ocr-tag/merge-tag-json";
import { buildOcrTagDebug } from "@/lib/ocr-tag/pipeline-debug";
import { INBOUND_OCR_SYSTEM_PROMPT } from "@/lib/inbound-ocr-prompt";
import { printOcrTagPipeline } from "@/lib/ocr-tag/debug-print";
import { parseOcrTagJsonFromModelText } from "@/lib/ocr-tag/tag-json";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

export const maxDuration = 120;

/** 仅根据 OCR 原文做结构化（可传用户手工改过的文本） */
export async function POST(req: NextRequest) {
  if (!isLoggedIn(req)) {
    return NextResponse.json({ ok: false, error: "未登录" }, { status: 401 });
  }

  let body: { text?: string };
  try {
    body = (await req.json()) as { text?: string };
  } catch {
    return NextResponse.json({ ok: false, error: "JSON 无效" }, { status: 400 });
  }

  const ocrText = String(body.text ?? "").trim();
  if (!ocrText) {
    return NextResponse.json({ ok: false, error: "text 不能为空" }, { status: 400 });
  }

  const qwenUser = `以下为服装吊牌 OCR 纯文本。请提取品名、货号(SKU)、颜色、尺码、吊牌价/零售价、类目。禁止把「检验/质检/执行标准」当作货号。尺码「100」不要写成「16」。\n\n${ocrText}`;
  const lines = ocrText
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((text, i) => ({ index: i + 1, text }));

  try {
    const pool = getPool();
    const userId = getSessionUserId(req);
    const merchant = userId ? await getMerchantByOwner(pool, userId) : null;
    const engines = await resolveEffectiveEngines(pool, merchant?.id ?? null);
    const systemPrompt = engines.llm.struct_prompt?.trim() || INBOUND_OCR_SYSTEM_PROMPT;

    const modelRaw = await invokeLlm(engines.llm, {
      system: systemPrompt,
      user: qwenUser,
      timeoutMs: 90_000,
    });
    const llm = parseOcrTagJsonFromModelText(modelRaw);
    const data = mergeOcrTagResult(llm, ocrText);
    const log = buildOcrTagDebug({
      step: "reparse-ocr-tag",
      model: engines.llm.model_name,
      ocrEngineName: engines.ocr.name,
      llmEngineName: engines.llm.name,
      paddle: { fullText: ocrText, lines },
      qwen: { system: systemPrompt, user: qwenUser, raw: modelRaw, parsed: llm },
      final: data,
    });
    printOcrTagPipeline({
      tag: "POST /api/ocr-tag/parse",
      paddleOcrText: ocrText,
      qwenSystem: systemPrompt,
      qwenUser,
      qwenModelRaw: modelRaw,
      qwenParsed: llm,
      finalResult: data,
    });
    return NextResponse.json({ ok: true, data, ocrText, log });
  } catch (e) {
    const message = e instanceof Error ? e.message : "解析失败";
    return NextResponse.json(
      { ok: false, error: `${message}。可在【系统设置 → AI 设置】切换引擎后重试` },
      { status: 500 }
    );
  }
}
