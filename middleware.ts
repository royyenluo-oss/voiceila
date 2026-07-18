import { NextResponse, type NextRequest } from "next/server";
import {
  getRequestHost,
  hostForbiddenResponse,
  isAllowedHost,
  isAllowedRequestOrigin,
  pageHostForbiddenResponse,
} from "@/lib/auth/allowed-host";
import { getAdminActivityValid } from "@/lib/auth/session-activity";
import { getVerifiedAdminPhone } from "@/lib/auth/admin-session";
import { getSessionUserId } from "@/lib/auth/session-user";

const SENSITIVE_AUTH_API = [
  "/api/auth/send-code",
  "/api/auth/admin-send-code",
  "/api/auth/phone-login",
  "/api/auth/admin-login",
  "/api/auth/bind-phone",
];

/** 小程序原生 wx.request 不带 Origin/Referer，靠 wx.login code + Host 白名单 */
const WECHAT_MP_AUTH_API = [
  "/api/auth/wechat/mp-login",
  "/api/auth/wechat/mp-phone",
  "/api/auth/wechat/mp-bridge",
  "/api/mp/location-pick",
];

/** 微信扫码链路：Host 白名单即可（state 防 CSRF），勿强制 Origin 以免部分浏览器/微信内置页不带 Referer */

const MERCHANT_BIND_PHONE = "/bind-phone";
const MERCHANT_ONBOARDING_PREFIX = "/onboarding";
const MERCHANT_PICK_LOCATION_PATH = "/onboarding/pick-location";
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

const STAFF_PROTECTED_PREFIX = "/staff";
const STAFF_PUBLIC = "/staff/login";
const LEGACY_ADMIN_PREFIX = "/admin";

function isMerchantProtectedPath(pathname: string): boolean {
  return MERCHANT_PROTECTED_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

function isOnboardingPath(pathname: string): boolean {
  return pathname === MERCHANT_ONBOARDING_PREFIX || pathname.startsWith(`${MERCHANT_ONBOARDING_PREFIX}/`);
}

function isPickLocationPath(pathname: string): boolean {
  return pathname === MERCHANT_PICK_LOCATION_PATH;
}

async function isMerchantLoggedIn(req: NextRequest) {
  return !!(await getSessionUserId(req));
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
    const isSensitiveAuth = SENSITIVE_AUTH_API.some(
      (p) => pathname === p || pathname.startsWith(`${p}/`)
    );
    const isWechatMpAuth = WECHAT_MP_AUTH_API.some(
      (p) => pathname === p || pathname.startsWith(`${p}/`)
    );
    if (isSensitiveAuth && !isWechatMpAuth && !isAllowedRequestOrigin(request)) {
      return hostForbiddenResponse();
    }
    // P1.11: 对 cookie 认证的写操作强制 Origin 校验（防 CSRF）
    const isWriteMethod = ["POST", "PUT", "DELETE", "PATCH"].includes(request.method);
    const isCallbackApi =
      pathname.startsWith("/api/auth/wechat/callback") ||
      pathname.startsWith("/api/payment/") ||
      pathname.startsWith("/api/public/") ||
      pathname.startsWith("/api/alipay/");
    if (isWriteMethod && !isWechatMpAuth && !isCallbackApi && !isAllowedRequestOrigin(request)) {
      return hostForbiddenResponse();
    }
    return NextResponse.next();
  }

  if (pathname.startsWith(LEGACY_ADMIN_PREFIX)) {
    const url = request.nextUrl.clone();
    url.pathname = `${STAFF_PROTECTED_PREFIX}${pathname.slice(LEGACY_ADMIN_PREFIX.length)}`;
    return NextResponse.redirect(url);
  }

  const isStaffArea = pathname.startsWith(STAFF_PROTECTED_PREFIX);
  const isStaffLogin = pathname === STAFF_PUBLIC;
  const isMerchantLogin = pathname === "/login";
  const isBindPhone = pathname === MERCHANT_BIND_PHONE;
  const isOfficialHome = pathname === "/";

  if (isStaffArea) {
    if (isStaffLogin) {
      if (await isAdminLoggedIn(request)) {
        const url = request.nextUrl.clone();
        url.pathname = "/staff/crm";
        return NextResponse.redirect(url);
      }
      return NextResponse.next();
    }
    if (!(await isAdminLoggedIn(request))) {
      const url = request.nextUrl.clone();
      url.pathname = STAFF_PUBLIC;
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if ((await isMerchantLoggedIn(request)) && isOfficialHome) {
    const url = request.nextUrl.clone();
    url.pathname = MERCHANT_APP_HOME;
    return NextResponse.redirect(url);
  }

  const merchantLoggedIn = await isMerchantLoggedIn(request);
  const isMerchantProtected = isMerchantProtectedPath(pathname);

  // 地图选点页：员工后台/商户设置等共用，不要求商户 Session（结果存 sessionStorage）
  if (isPickLocationPath(pathname)) {
    return NextResponse.next();
  }

  if (!merchantLoggedIn && (isMerchantProtected || isBindPhone || isOnboardingPath(pathname))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  if (merchantLoggedIn && isMerchantLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/store-select";
    return NextResponse.redirect(url);
  }
  if (merchantLoggedIn && isBindPhone) {
    return NextResponse.next();
  }

  if (pathname === "/merchants") {
    const url = request.nextUrl.clone();
    url.pathname = (await isAdminLoggedIn(request)) ? "/staff/crm" : "/";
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
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|MP_verify_.*\\.txt$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|txt|ico)$).*)",
  ],
};
