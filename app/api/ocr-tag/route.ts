import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { isLoggedIn, getSessionUserId } from "@/lib/auth/session-user";
import { resolveEffectiveEngines } from "@/lib/ai/resolve-config";
import { invokeOcrWithFailover, invokeLlmWithFailover } from "@/lib/ai/engine-failover";
import { logOcrApiUsage } from "@/lib/ai/ocr-usage";
import { mergeOcrTagResult } from "@/lib/ocr-tag/merge-tag-json";
import { parseTagFieldsFromOcrText } from "@/lib/ocr-tag/parse-tag-from-ocr-text";
import { buildOcrTagDebug } from "@/lib/ocr-tag/pipeline-debug";
import { buildInboundUserPrompt, resolveInboundLlmPrompts } from "@/lib/inbound-ocr-prompt";
import {
  PURCHASE_LIST_SYSTEM_PROMPT,
  buildPurchaseListUserPrompt,
  resolvePurchaseListItems,
  shouldUsePurchaseListPipeline,
} from "@/lib/inbound-purchase-list";
import { printOcrTagPipeline } from "@/lib/ocr-tag/debug-print";
import { parseOcrTagJsonFromModelText } from "@/lib/ocr-tag/tag-json";
import { getMerchantByOwner } from "@/lib/merchant/ensure";
import { logOcrRecognition } from "@/lib/product-images/ocr-log";
import { assertUsageAllowed, incrementUsage } from "@/lib/billing/subscription-service";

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
    const userId = await getSessionUserId(req);
    const merchant = userId ? await getMerchantByOwner(pool, userId) : null;
    if (merchant) {
      const metric = source === "sales" ? "sales_photo" : "inbound_photo";
      const gate = await assertUsageAllowed(pool, merchant.id, metric);
      if (!gate.check.ok) {
        return NextResponse.json(
          {
            ok: false,
            error: "本月拍照额度已用完，请升级套餐后继续使用",
            code: "QUOTA_EXCEEDED",
            metric: gate.check.metric,
            limit: gate.check.limit,
            used: gate.check.used,
            planId: gate.check.planId,
            upgradePath: "/settings/billing",
          },
          { status: 402 }
        );
      }
    }
    const engines = await resolveEffectiveEngines(pool, merchant?.id ?? null);

    let paddle;
    let ocrProvider = engines.ocr;
    try {
      const ocrOut = await invokeOcrWithFailover(pool, merchant?.id ?? null, upload, 180_000);
      paddle = ocrOut.result;
      ocrProvider = ocrOut.provider;
      void logOcrApiUsage(pool, {
        provider: ocrProvider,
        merchantId: merchant?.id ?? null,
        storeId,
        status: "ok",
        requestSummary: `ocr-tag:${upload.name || "upload"}${ocrOut.switched ? ":failover" : ""}`,
      }).catch(() => undefined);
      for (const err of ocrOut.errors) {
        void logOcrApiUsage(pool, {
          provider: err.provider,
          merchantId: merchant?.id ?? null,
          storeId,
          status: "error",
          errorMessage: err.message,
          requestSummary: `ocr-tag:${upload.name || "upload"}:failover-attempt`,
        }).catch(() => undefined);
      }
    } catch (ocrErr) {
      void logOcrApiUsage(pool, {
        provider: engines.ocr,
        merchantId: merchant?.id ?? null,
        storeId,
        status: "error",
        errorMessage: ocrErr instanceof Error ? ocrErr.message : "OCR 失败",
        requestSummary: `ocr-tag:${upload.name || "upload"}`,
      }).catch(() => undefined);
      throw ocrErr;
    }
    const ocrText = paddle.text;
    if (!ocrText.trim()) {
      return NextResponse.json({ ok: false, error: "OCR 未识别到文字，可在系统设置中切换 OCR 引擎后重试" }, { status: 422 });
    }

    const isPurchaseList = shouldUsePurchaseListPipeline(ocrText);

    if (isPurchaseList) {
      let llmProvider = engines.llm;
      let systemPrompt = PURCHASE_LIST_SYSTEM_PROMPT;
      let qwenUser = buildPurchaseListUserPrompt(ocrText);
      let modelRaw: string | undefined;
      let purchaseItems = resolvePurchaseListItems(ocrText);
      let ruleFallback = purchaseItems.length > 0;

      try {
        const llmOut = await invokeLlmWithFailover(
          pool,
          merchant?.id ?? null,
          () => ({
            system: PURCHASE_LIST_SYSTEM_PROMPT,
            user: buildPurchaseListUserPrompt(ocrText),
          }),
          90_000,
        );
        modelRaw = llmOut.result;
        llmProvider = llmOut.provider;
        purchaseItems = resolvePurchaseListItems(ocrText, modelRaw);
        ruleFallback = false;
      } catch {
        ruleFallback = true;
        purchaseItems = resolvePurchaseListItems(ocrText);
      }

      if (!purchaseItems.length) {
        return NextResponse.json({ ok: false, error: "未从清单中识别到商品行，请检查图片清晰度" }, { status: 422 });
      }

      const log = buildOcrTagDebug({
        step: "upload-ocr-purchase-list",
        model: llmProvider.model_name,
        ocrEngineName: ocrProvider.name,
        llmEngineName: llmProvider.name,
        paddle: { fullText: ocrText, lines: paddle.lines },
        qwen: {
          system: systemPrompt,
          user: qwenUser,
          raw: modelRaw,
          parsed: { purchaseItems },
          ruleFallback,
        },
        final: {
          sku: "",
          name: purchaseItems.map((i) => i.name).join("、"),
          color: "",
          size: "",
          price: "",
          category: "",
          barcode: "",
        },
      });

      return NextResponse.json({
        ok: true,
        docType: "purchase_list",
        purchaseItems,
        ocrText,
        log,
        prompts: { system: systemPrompt, user: qwenUser },
        engines: { ocr: ocrProvider.name, llm: llmProvider.name },
      });
    }

    let llmProvider = engines.llm;
    const llmPrompts = resolveInboundLlmPrompts(engines.llm);
    let systemPrompt = llmPrompts.systemPrompt;
    let qwenUser = buildInboundUserPrompt(ocrText, llmPrompts.userPromptTemplate);
    let data;
    let modelRaw: string | undefined;
    let llmParsed: ReturnType<typeof parseOcrTagJsonFromModelText> | undefined;
    let ruleFallback = false;
    try {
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
        90_000,
      );
      modelRaw = llmOut.result;
      llmProvider = llmOut.provider;
      const usedPrompts = resolveInboundLlmPrompts(llmProvider);
      systemPrompt = usedPrompts.systemPrompt;
      qwenUser = buildInboundUserPrompt(ocrText, usedPrompts.userPromptTemplate);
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
      model: llmProvider.model_name,
      ocrEngineName: ocrProvider.name,
      llmEngineName: llmProvider.name,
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
    if (merchant) {
      const metric = source === "sales" ? "sales_photo" : "inbound_photo";
      void incrementUsage(pool, merchant.id, metric).catch(() => undefined);
      void incrementUsage(pool, merchant.id, "ai_calls").catch(() => undefined);
    }
    return NextResponse.json({
      ok: true,
      docType: "tag",
      data,
      ocrText,
      log,
      prompts: { system: systemPrompt, user: qwenUser },
      engines: { ocr: ocrProvider.name, llm: llmProvider.name },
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
