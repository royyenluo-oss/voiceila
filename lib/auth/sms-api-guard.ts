import { NextResponse } from "next/server";
import { getRequestHost, hostForbiddenResponse, isAllowedHost, isAllowedRequestOrigin } from "@/lib/auth/allowed-host";

/** 短信/登录相关 API 入口统一校验，阻断未授权域名盗用 */
export function guardSmsRelatedApi(req: Request): NextResponse | null {
  const host = getRequestHost(req);
  if (!isAllowedHost(host)) {
    return hostForbiddenResponse();
  }
  if (!isAllowedRequestOrigin(req)) {
    return hostForbiddenResponse();
  }
  return null;
}
