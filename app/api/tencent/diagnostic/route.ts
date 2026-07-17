import { NextRequest } from "next/server";
import { jsonErr, jsonOk } from "@/lib/api/json-error";
import { runTencentLbsDiagnostic } from "@/lib/tencent/diagnostic";

/** 腾讯地图 + 公众号 JSSDK 诊断（返回具体 status / message） */
export async function GET(req: NextRequest) {
  try {
    const report = await runTencentLbsDiagnostic(req);
    return jsonOk(report);
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "诊断失败", 500);
  }
}
