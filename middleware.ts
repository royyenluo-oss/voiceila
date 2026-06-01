import { NextResponse, type NextRequest } from "next/server";
import { getMerchantActivityValid, getAdminActivityValid } from "@/lib/auth/session-activity";

const MERCHANT_BIND_PHONE = "/bind-phone";

const MERCHANT_PROTECTED = [
  "/",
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

function isMerchantLoggedIn(req: NextRequest) {
  const uid = req.cookies.get("voiceila_user_id")?.value ?? "";
  if (!UUID.test(uid)) return false;
  return getMerchantActivityValid(req);
}

function isAdminLoggedIn(req: NextRequest) {
  if (req.cookies.get("voiceila_admin_session")?.value !== "1") return false;
  return getAdminActivityValid(req);
}

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname.startsWith("/api/")) return NextResponse.next();

  const isAdminArea = pathname.startsWith(ADMIN_PROTECTED_PREFIX);
  const isAdminLogin = pathname === ADMIN_PUBLIC;
  const isMerchantLogin = pathname === "/login";
  const isBindPhone = pathname === MERCHANT_BIND_PHONE;

  if (isAdminArea) {
    if (isAdminLogin) {
      if (isAdminLoggedIn(request)) {
        const url = request.nextUrl.clone();
        url.pathname = "/admin/merchants";
        return NextResponse.redirect(url);
      }
      return NextResponse.next();
    }
    if (!isAdminLoggedIn(request)) {
      const url = request.nextUrl.clone();
      url.pathname = ADMIN_PUBLIC;
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  const isMerchantProtected = MERCHANT_PROTECTED.includes(pathname);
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
    url.pathname = isAdminLoggedIn(request) ? "/admin/merchants" : "/";
    return NextResponse.redirect(url);
  }

  if (pathname === "/sales" || pathname.startsWith("/sales/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
