/** 底部 Tab 根路由：仅这些路径显示底栏导航 */
export const H5_BOTTOM_NAV_ROUTES = ["/dashboard", "/inbound", "/assistant", "/skills", "/settings"] as const;

/** H5 主 Tab 区域（含子路径）：使用 H5 顶栏样式 */
export const H5_TAB_ROUTE_PREFIXES = ["/dashboard", "/inbound", "/assistant", "/skills", "/analytics", "/settings"] as const;

export function isH5TabRoute(pathname: string): boolean {
  return H5_TAB_ROUTE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** 仅 Tab 根页显示底栏；/settings/shop、/settings/templates 等二级页隐藏 */
export function shouldShowH5BottomNav(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, "") || "/";
  return (H5_BOTTOM_NAV_ROUTES as readonly string[]).includes(p);
}
