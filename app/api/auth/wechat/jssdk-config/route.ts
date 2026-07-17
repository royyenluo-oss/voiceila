import { NextRequest } from "next/server";
import { buildWechatJssdkConfig } from "@/lib/auth/wechat-jssdk";
import { jsonErr, jsonOk } from "@/lib/api/json-error";

export async function GET(req: NextRequest) {
  const url = req.nextUrl.searchParams.get("url")?.trim();
  if (!url) return jsonErr("缺少 url 参数");

  try {
    const cfg = await buildWechatJssdkConfig(url);
    if (!cfg) return jsonErr("未配置 WX_OFFICIAL_APPID / WX_OFFICIAL_SECRET", 503);
    return jsonOk({
      ...cfg,
      jsApiList: ["getLocation", "openLocation"],
      debug:
        process.env.WX_JSSDK_DEBUG === "1" || process.env.NEXT_PUBLIC_WX_JSSDK_DEBUG === "1",
      note: "公众号 JSSDK 1.6.0 不含 chooseLocation，地图选点请使用腾讯 locpicker",
    });
  } catch (e) {
    return jsonErr(e instanceof Error ? e.message : "JSSDK 配置失败", 500);
  }
}
