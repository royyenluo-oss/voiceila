/** 底部 Tab 对应的 H5 页面：使用开单页同款顶栏，隐藏 PC/橘色 mobile topbar */
export const H5_TAB_ROUTE_PREFIXES = ["/dashboard", "/inbound", "/analytics", "/settings"] as const;

export function isH5TabRoute(pathname: string): boolean {
  return H5_TAB_ROUTE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
