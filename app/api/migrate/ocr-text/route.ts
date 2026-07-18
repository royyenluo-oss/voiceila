import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getSessionUserId } from "@/lib/auth/session-user";
import { assertImageUpload, assertBatchLimits, UploadPolicyError } from "@/lib/uploads/policy";
import { Deadline } from "@/lib/platform/deadline";
import { enforcePaidServiceGate } from "@/lib/ai/cost-gate";
import { invokeOcrWithFailover } from "@/lib/ai/engine-failover";
import { logOcrApiUsage } from "@/lib/ai/ocr-usage";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ ok: false, error: "未登录" }, { status: 401 });
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ ok: false, error: "无法读取表单" }, { status: 400 });
  }
  const files = form.getAll("files").filter((x): x is File => x instanceof File);
  if (!files.length) {
    return NextResponse.json({ ok: false, error: "请上传至少一张图片（字段名 files）" }, { status: 400 });
  }
  try {
    assertBatchLimits(files, { maxFiles: 4, maxTotalBytes: 20 * 1024 * 1024 });
    for (const f of files) {
      await assertImageUpload(f, { maxSizeBytes: 10 * 1024 * 1024 });
    }
  } catch (e) {
    if (e instanceof UploadPolicyError) {
      return NextResponse.json({ ok: false, error: e.code }, { status: e.status });
    }
    throw e;
  }
  const gate = await enforcePaidServiceGate({ req, userId, service: "migrate-ocr" });
  if (gate) return gate;

  try {
    const pool = getPool();
    const merchant = userId ? await getMerchantByOwner(pool, userId) : null;
    const merchantId = merchant?.id ?? null;
    const parts: string[] = [];
    for (const f of files) {
      try {
        const ocrOut = await invokeOcrWithFailover(pool, merchantId, f, Deadline.after(100_000));
        parts.push(`--- ${f.name} ---\n${ocrOut.result.text}`);
        void logOcrApiUsage(pool, {
          provider: ocrOut.provider,
          merchantId,
          status: "ok",
          requestSummary: `migrate-ocr:${f.name}${ocrOut.switched ? ":failover" : ""}`,
        }).catch(() => undefined);
        for (const err of ocrOut.errors) {
          void logOcrApiUsage(pool, {
            provider: err.provider,
            merchantId,
            status: "error",
            errorMessage: err.message,
            requestSummary: `migrate-ocr:${f.name}:failover-attempt`,
          }).catch(() => undefined);
        }
      } catch (ocrErr) {
        void logOcrApiUsage(pool, {
          provider: { id: "", name: "OCR" },
          merchantId,
          status: "error",
          errorMessage: ocrErr instanceof Error ? ocrErr.message : "OCR 失败",
          requestSummary: `migrate-ocr:${f.name}`,
        }).catch(() => undefined);
        throw ocrErr;
      }
    }
    return NextResponse.json({ ok: true, ocrText: parts.join("\n\n") });
  } catch (e) {
    const message = e instanceof Error ? e.message : "OCR 失败";
    const aborted = e instanceof Error && /aborted|timeout/i.test(e.message);
    return NextResponse.json({ ok: false, error: message }, { status: aborted ? 504 : 500 });
  }
}
