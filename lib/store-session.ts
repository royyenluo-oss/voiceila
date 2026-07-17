export const STORE_COOKIE_KEY = "current_store_id";

export function setCurrentStoreCookie(storeId: string) {
  document.cookie = `${STORE_COOKIE_KEY}=${storeId}; path=/; max-age=2592000; samesite=lax`;
}

/** 服务端 API 写入当前门店 Cookie */
export function attachStoreCookie<T extends import("next/server").NextResponse>(res: T, storeId: string): T {
  res.cookies.set(STORE_COOKIE_KEY, storeId, {
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
    sameSite: "lax",
  });
  return res;
}

export function getCurrentStoreCookie() {
  if (typeof document === "undefined") return null;
  const found = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${STORE_COOKIE_KEY}=`));
  return found ? decodeURIComponent(found.split("=")[1]) : null;
}
