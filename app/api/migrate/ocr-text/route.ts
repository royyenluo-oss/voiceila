import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { isLoggedIn, getSessionUserId } from "@/lib/auth/session-user";
import { resolveEffectiveEngines } from "@/lib/ai/resolve-config";
import { invokeOcr } from "@/lib/ai/unified-client";
import { getMerchantByOwner } from "@/lib/merchant/ensure";

export const maxDuration = 120;

export async function POST(req: NextRequest) {
  if (!isLoggedIn(req)) {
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
    const pool = getPool();
    const userId = getSessionUserId(req);
    const merchant = userId ? await getMerchantByOwner(pool, userId) : null;
    const engines = await resolveEffectiveEngines(pool, merchant?.id ?? null);
    const parts: string[] = [];
    for (const f of files) {
      const paddle = await invokeOcr(engines.ocr, f, 55_000);
      parts.push(`--- ${f.name} ---\n${paddle.text}`);
    }
    return NextResponse.json({ ok: true, ocrText: parts.join("\n\n") });
  } catch (e) {
    const message = e instanceof Error ? e.message : "OCR 失败";
    const aborted = e instanceof Error && /aborted|timeout/i.test(e.message);
    return NextResponse.json({ ok: false, error: message }, { status: aborted ? 504 : 500 });
  }
}
