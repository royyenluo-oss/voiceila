import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { Deadline } from "@/lib/platform/deadline";
import { enforcePaidServiceGate } from "@/lib/ai/cost-gate";
import { resolveEffectiveEngines } from "@/lib/ai/resolve-config";
import { invokeLlmWithFailover } from "@/lib/ai/engine-failover";
import { mergeOcrTagResult } from "@/lib/ocr-tag/merge-tag-json";
import { buildOcrTagDebug } from "@/lib/ocr-tag/pipeline-debug";
import { buildInboundUserPrompt, resolveInboundLlmPrompts } from "@/lib/inbound-ocr-prompt";
import { printOcrTagPipeline } from "@/lib/ocr-tag/debug-print";
import { parseOcrTagJsonFromModelText } from "@/lib/ocr-tag/tag-json";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

export const maxDuration = 120;

/** 仅根据 OCR 原文做结构化（可传用户手工改过的文本） */
export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) {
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

  const gate = await enforcePaidServiceGate({ req, userId, service: "ocr-parse" });
  if (gate) return gate;

  const lines = ocrText
    .split(/\r?\n/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((text, i) => ({ index: i + 1, text }));

  try {
    const pool = getPool();
    const merchant = userId ? await getMerchantByOwner(pool, userId) : null;
    const engines = await resolveEffectiveEngines(pool, merchant?.id ?? null);
    const { systemPrompt, userPromptTemplate } = resolveInboundLlmPrompts(engines.llm);
    const qwenUser = buildInboundUserPrompt(ocrText, userPromptTemplate);

    const llmOut = await invokeLlmWithFailover(
      pool,
      merchant?.id ?? null,
      (provider) => {
        const prompts = resolveInboundLlmPrompts(provider);
        return {
          system: prompts.systemPrompt,
          user: buildInboundUserPrompt(ocrText, prompts.userPromptTemplate),
        };
      },
      Deadline.after(100_000),
    );
    const modelRaw = llmOut.result;
    const llmProvider = llmOut.provider;
    const llm = parseOcrTagJsonFromModelText(modelRaw);
    const data = mergeOcrTagResult(llm, ocrText, modelRaw);
    const log = buildOcrTagDebug({
      step: "reparse-ocr-tag",
      model: llmProvider.model_name,
      ocrEngineName: engines.ocr.name,
      llmEngineName: llmProvider.name,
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
    return NextResponse.json({ ok: true, data, ocrText, log, prompts: { system: systemPrompt, user: qwenUser } });
  } catch (e) {
    const message = e instanceof Error ? e.message : "解析失败";
    return NextResponse.json(
      { ok: false, error: `${message}。可在【系统设置 → AI 设置】切换引擎后重试` },
      { status: 500 }
    );
  }
}
