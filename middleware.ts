import { NextResponse, type NextRequest } from "next/server";
import {
  getRequestHost,
  hostForbiddenResponse,
  isAllowedHost,
  isAllowedRequestOrigin,
  pageHostForbiddenResponse,
} from "@/lib/auth/allowed-host";
import { getMerchantActivityValid, getAdminActivityValid } from "@/lib/auth/session-activity";
import { getVerifiedAdminPhone } from "@/lib/auth/admin-session";

const SENSITIVE_AUTH_API = [
  "/api/auth/send-code",
  "/api/auth/admin-send-code",
  "/api/auth/phone-login",
  "/api/auth/admin-login",
  "/api/auth/bind-phone",
  "/api/auth/wechat/mp-login",
];

/** 微信扫码链路：Host 白名单即可（state 防 CSRF），勿强制 Origin 以免部分浏览器/微信内置页不带 Referer */

const MERCHANT_BIND_PHONE = "/bind-phone";
/** 商户登录后默认业务首页：销售开单 */
export const MERCHANT_APP_HOME = "/dashboard";

const MERCHANT_PROTECTED_PREFIXES = [
  "/dashboard",
  "/store-select",
  "/stores",
  "/inbound",
  "/inventory",
  "/members",
  "/orders",
  "/analytics",
  "/migrate",
  "/settings",
];

const ADMIN_PROTECTED_PREFIX = "/admin";
const ADMIN_PUBLIC = "/admin/login";

const UUID = /^[0-9a-f-]{36}$/i;

function isMerchantProtectedPath(pathname: string): boolean {
  return MERCHANT_PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

function isMerchantLoggedIn(req: NextRequest) {
  const uid = req.cookies.get("voiceila_user_id")?.value ?? "";
  if (!UUID.test(uid)) return false;
  return getMerchantActivityValid(req);
}

async function isAdminLoggedIn(req: NextRequest) {
  if (!(await getVerifiedAdminPhone(req))) return false;
  return getAdminActivityValid(req);
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const host = getRequestHost(request);

  if (!isAllowedHost(host)) {
    if (pathname.startsWith("/api/")) {
      return hostForbiddenResponse();
    }
    return pageHostForbiddenResponse();
  }

  if (pathname.startsWith("/api/")) {
    if (SENSITIVE_AUTH_API.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
      if (!isAllowedRequestOrigin(request)) {
        return hostForbiddenResponse();
      }
    }
    return NextResponse.next();
  }

  const isAdminArea = pathname.startsWith(ADMIN_PROTECTED_PREFIX);
  const isAdminLogin = pathname === ADMIN_PUBLIC;
  const isMerchantLogin = pathname === "/login";
  const isBindPhone = pathname === MERCHANT_BIND_PHONE;
  const isOfficialHome = pathname === "/";

  if (isAdminArea) {
    if (isAdminLogin) {
      if (await isAdminLoggedIn(request)) {
        const url = request.nextUrl.clone();
        url.pathname = "/admin/merchants";
        return NextResponse.redirect(url);
      }
      return NextResponse.next();
    }
    if (!(await isAdminLoggedIn(request))) {
      const url = request.nextUrl.clone();
      url.pathname = ADMIN_PUBLIC;
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if (isMerchantLoggedIn(request) && isOfficialHome) {
    const url = request.nextUrl.clone();
    url.pathname = MERCHANT_APP_HOME;
    return NextResponse.redirect(url);
  }

  const isMerchantProtected = isMerchantProtectedPath(pathname);
  if (!isMerchantLoggedIn(request) && (isMerchantProtected || isBindPhone)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  if (isMerchantLoggedIn(request) && isMerchantLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/store-select";
    return NextResponse.redirect(url);
  }
  if (isMerchantLoggedIn(request) && isBindPhone) {
    return NextResponse.next();
  }

  if (pathname === "/merchants") {
    const url = request.nextUrl.clone();
    url.pathname = (await isAdminLoggedIn(request)) ? "/admin/merchants" : "/";
    return NextResponse.redirect(url);
  }

  if (pathname === "/sales" || pathname.startsWith("/sales/")) {
    const url = request.nextUrl.clone();
    url.pathname = MERCHANT_APP_HOME;
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
