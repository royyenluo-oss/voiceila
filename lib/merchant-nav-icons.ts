import type { MerchantMenuKey } from "@/lib/auth/menu-permissions";

/** 侧栏菜单图标（来自 log/dashboard 切图） */
export const MERCHANT_NAV_ICONS: Partial<Record<MerchantMenuKey, string>> = {
  dashboard: "/dashboard/nav-sales.png",
  stores: "/dashboard/nav-stores.png",
  inbound: "/dashboard/nav-inbound.png",
  inventory: "/dashboard/nav-inventory.png",
  members: "/dashboard/nav-members.png",
  orders: "/dashboard/nav-orders.png",
  analytics: "/dashboard/nav-analytics.png",
  migrate: "/dashboard/nav-migrate.png",
  settings: "/dashboard/nav-settings.png",
};

export const MERCHANT_BRAND = {
  logo: "/dashboard/logo-mark.png",
  title: "Voiceila进销存",
  subtitle: "智能管理系统",
} as const;
