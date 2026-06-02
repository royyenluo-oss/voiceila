/** 商户侧菜单权限键，与路由一一对应 */
export const MERCHANT_MENU_ITEMS = [
  { key: "dashboard", href: "/dashboard", label: "销售开单" },
  { key: "stores", href: "/stores", label: "门店管理" },
  { key: "inbound", href: "/inbound", label: "商品入库" },
  { key: "inventory", href: "/inventory", label: "库存管理" },
  { key: "members", href: "/members", label: "会员管理" },
  { key: "orders", href: "/orders", label: "历史开单" },
  { key: "analytics", href: "/analytics", label: "数据统计" },
  { key: "migrate", href: "/migrate", label: "一键搬家" },
  { key: "settings", href: "/settings", label: "系统设置" },
  { key: "roles", href: "/settings?tab=roles", label: "角色权限" },
] as const;

export type MerchantMenuKey = (typeof MERCHANT_MENU_ITEMS)[number]["key"];

/** 店员固定权限 */
export const STAFF_PERMISSIONS: MerchantMenuKey[] = ["dashboard", "inbound", "inventory", "orders"];

/** 商户老板默认可分配的全部菜单（不含 roles 时仍可通过 settings 进入） */
export const OWNER_DEFAULT_PERMISSIONS: MerchantMenuKey[] = MERCHANT_MENU_ITEMS.map((m) => m.key);

export function filterNavByPermissions(permissions: string[]) {
  const effective =
    permissions.length > 0 ? [...permissions] : [...OWNER_DEFAULT_PERMISSIONS];
  if (effective.includes("sales") && !effective.includes("dashboard")) {
    effective.push("dashboard");
  }
  const set = new Set(effective);
  const items = MERCHANT_MENU_ITEMS.filter((m) => {
    if (m.key === "roles") return set.has("roles") || set.has("settings");
    return set.has(m.key);
  }).filter((m) => m.key !== "roles");
  return items.length > 0 ? items : MERCHANT_MENU_ITEMS.filter((m) => m.key !== "roles");
}

export function canAccessPath(pathname: string, permissions: string[]): boolean {
  const perms = [...permissions];
  if (perms.includes("sales") && !perms.includes("dashboard")) perms.push("dashboard");
  const set = new Set(perms.length > 0 ? perms : OWNER_DEFAULT_PERMISSIONS);
  if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) return set.has("dashboard");
  const item = MERCHANT_MENU_ITEMS.find(
    (m) => pathname === m.href || pathname.startsWith(`${m.href}/`)
  );
  if (!item) return true;
  if (item.key === "settings" && pathname.includes("tab=roles")) return set.has("roles") || set.has("settings");
  return set.has(item.key);
}
