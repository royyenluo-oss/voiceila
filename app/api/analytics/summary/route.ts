import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/lib/auth/session-user";
import { getPool } from "@/lib/db/pool";
import { fetchStoreAnalyticsSummary } from "@/lib/analytics/store-summary";

export async function GET(req: NextRequest) {
  const userId = await getSessionUserId(req);
  if (!userId) {
    return NextResponse.json({ ok: false, message: "未登录" }, { status: 401 });
  }

  const sp = req.nextUrl.searchParams;
  const storeId = sp.get("storeId")?.trim() ?? "";
  if (!storeId) {
    return NextResponse.json({ ok: false, message: "缺少 storeId" }, { status: 400 });
  }

  const range = Number(sp.get("range") ?? 30);
  const rangeDays = range === 7 || range === 90 ? range : 30;
  const storeName = sp.get("storeName")?.trim() ?? "";

  try {
    const summary = await fetchStoreAnalyticsSummary(getPool(), userId, storeId, rangeDays, storeName);
    return NextResponse.json({ ok: true, summary });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("无权")) {
      return NextResponse.json({ ok: false, message: msg }, { status: 403 });
    }
    return NextResponse.json({ ok: false, message: msg }, { status: 400 });
  }
}
