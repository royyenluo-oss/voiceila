import { NextRequest } from "next/server";
import { jsonOk } from "@/lib/api/json-error";
import {
  getTencentLbsSdkKey,
  getTencentLbsSdkReferer,
  getTencentLbsSiteHost,
  isTencentLbsSplitConfigured,
} from "@/lib/env/tencent-lbs";

/** 仅返回前端选点所需的 SDK Key（不下发 WebService Key） */
export async function GET(req: NextRequest) {
  const key = getTencentLbsSdkKey();
  const referer = getTencentLbsSdkReferer();
  const siteHost = getTencentLbsSiteHost(req);
  const splitKeys = isTencentLbsSplitConfigured();

  if (!key) {
    return jsonOk({
      configured: false,
      key: "",
      referer,
      siteHost,
      splitKeys,
      hint: "请配置 NEXT_PUBLIC_TENCENT_LBS_SDK_KEY（或 VITE_TENCENT_LBS_SDK_KEY）；referer 填控制台 SDK Key 名称",
    });
  }

  return jsonOk({
    configured: true,
    key,
    referer,
    siteHost,
    splitKeys,
    keyRole: "sdk",
    hint: splitKeys
      ? "已拆分 SDK / WebService 双 Key；前端选点用 SDK Key，服务端搜索用 TENCENT_LBS_WEBSERVICE_KEY"
      : "建议拆分 SDK Key 与 WebService Key，避免选点消耗 WebService 日配额；诊断见 /api/tencent/diagnostic",
  });
}
