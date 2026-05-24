export const STORE_COOKIE_KEY = "current_store_id";

export function setCurrentStoreCookie(storeId: string) {
  document.cookie = `${STORE_COOKIE_KEY}=${storeId}; path=/; max-age=2592000; samesite=lax`;
}

export function getCurrentStoreCookie() {
  if (typeof document === "undefined") return null;
  const found = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${STORE_COOKIE_KEY}=`));
  return found ? decodeURIComponent(found.split("=")[1]) : null;
}
