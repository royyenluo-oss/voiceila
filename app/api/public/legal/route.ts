import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/lib/db/pool";
import { getLegalConfig } from "@/lib/legal-config";

export async function GET(req: NextRequest) {
  const type = req.nextUrl.searchParams.get("type");
  const pool = getPool();
  const cfg = await getLegalConfig(pool);

  if (type === "terms") {
    return NextResponse.json({ ok: true, type: "terms", title: "用户协议", content: cfg.termsContent });
  }
  if (type === "privacy") {
    return NextResponse.json({ ok: true, type: "privacy", title: "隐私政策", content: cfg.privacyContent });
  }

  return NextResponse.json({
    ok: true,
    terms: cfg.termsContent,
    privacy: cfg.privacyContent,
    updatedAt: cfg.updatedAt,
  });
}
