import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { isLoggedIn, getSessionUserId } from "@/lib/auth/session-user";
import { resolveEffectiveEngines } from "@/lib/ai/resolve-config";
import { invokeOcr, invokeLlm } from "@/lib/ai/unified-client";
import { mergeOcrTagResult } from "@/lib/ocr-tag/merge-tag-json";
import { parseTagFieldsFromOcrText } from "@/lib/ocr-tag/parse-tag-from-ocr-text";
import { buildOcrTagDebug } from "@/lib/ocr-tag/pipeline-debug";
import { buildInboundUserPrompt, resolveInboundLlmPrompts } from "@/lib/inbound-ocr-prompt";
import { printOcrTagPipeline } from "@/lib/ocr-tag/debug-print";
import { parseOcrTagJsonFromModelText } from "@/lib/ocr-tag/tag-json";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { logOcrRecognition } from "@/lib/product-images/ocr-log";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (!isLoggedIn(req)) {
    return NextResponse.json({ ok: false, error: "未登录" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "无法读取上传表单" }, { status: 400 });
  }

  const file = form.get("file");
  if (!file || !(file instanceof Blob)) {
    return NextResponse.json({ ok: false, error: "缺少图片字段 file" }, { status: 400 });
  }
  const upload = file as File;
  const storeId = String(form.get("storeId") ?? "").trim() || null;
  const source = String(form.get("source") ?? "inbound").trim() as "inbound" | "sales" | "inventory";

  try {
    const pool = getPool();
    const userId = getSessionUserId(req);
    const merchant = userId ? await getMerchantByOwner(pool, userId) : null;
    const engines = await resolveEffectiveEngines(pool, merchant?.id ?? null);

    const paddle = await invokeOcr(engines.ocr, upload, 180_000);
    const ocrText = paddle.text;
    if (!ocrText.trim()) {
      return NextResponse.json({ ok: false, error: "OCR 未识别到文字，可在系统设置中切换 OCR 引擎后重试" }, { status: 422 });
    }

    const { systemPrompt, userPromptTemplate } = resolveInboundLlmPrompts(engines.llm);
    const qwenUser = buildInboundUserPrompt(ocrText, userPromptTemplate);

    let data;
    let modelRaw: string | undefined;
    let llmParsed: ReturnType<typeof parseOcrTagJsonFromModelText> | undefined;
    let ruleFallback = false;
    try {
      modelRaw = await invokeLlm(engines.llm, {
        system: systemPrompt,
        user: qwenUser,
        timeoutMs: 90_000,
      });
      llmParsed = parseOcrTagJsonFromModelText(modelRaw);
      data = mergeOcrTagResult(llmParsed, ocrText, modelRaw);
    } catch {
      ruleFallback = true;
      const rules = parseTagFieldsFromOcrText(ocrText);
      data = mergeOcrTagResult(
        {
          sku: rules.sku ?? "",
          name: rules.name ?? "",
          color: rules.color ?? "",
          size: rules.size ?? "",
          price: rules.price ?? "",
          category: "服饰",
          barcode: rules.barcode ?? "",
        },
        ocrText,
        modelRaw
      );
    }

    if (storeId && userId) {
      void logOcrRecognition(pool, {
        storeId,
        userId,
        productCode: data.sku,
        barcode: data.barcode,
        ocrText,
        structuredJson: data,
        imagePath: "",
        source,
      }).catch(() => undefined);
    }

    const log = buildOcrTagDebug({
      step: "upload-ocr-tag",
      model: engines.llm.model_name,
      ocrEngineName: engines.ocr.name,
      llmEngineName: engines.llm.name,
      paddle: { fullText: ocrText, lines: paddle.lines },
      qwen: {
        system: systemPrompt,
        user: qwenUser,
        raw: modelRaw,
        parsed: llmParsed,
        ruleFallback,
      },
      final: data,
    });
    printOcrTagPipeline({
      tag: "POST /api/ocr-tag",
      paddleOcrText: ocrText,
      qwenSystem: systemPrompt,
      qwenUser,
      qwenModelRaw: modelRaw,
      qwenParsed: llmParsed,
      finalResult: data,
    });
    return NextResponse.json({
      ok: true,
      data,
      ocrText,
      log,
      prompts: { system: systemPrompt, user: qwenUser },
      engines: { ocr: engines.ocr.name, llm: engines.llm.name },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "服务端异常";
    const aborted = e instanceof Error && /aborted|timeout/i.test(e.message);
    return NextResponse.json(
      { ok: false, error: `${message}。可在【系统设置 → AI 设置】切换引擎后重试` },
      { status: aborted ? 504 : 500 }
    );
  }
}
