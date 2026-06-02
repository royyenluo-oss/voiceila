import type { NextRequest } from "next/server";

export function isHttpsRequest(req?: NextRequest | Request): boolean {
  if (!req) return process.env.NODE_ENV === "production";
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded === "https") return true;
  if (forwarded === "http") return false;
  if (req instanceof Request && "nextUrl" in req) {
    const nreq = req as NextRequest;
    if (nreq.nextUrl?.protocol === "https:") return true;
  }
  return process.env.NODE_ENV === "production";
}

/** 登录态 Cookie 通用选项（生产 HTTPS 下启用 Secure） */
export function sessionCookieOptions(req?: NextRequest | Request) {
  return {
    path: "/" as const,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttpsRequest(req),
  };
}
