export type StaffMenuKey =
  | "crm"
  | "merchants"
  | "ai"
  | "employees"
  | "legal"
  | "sms"
  | "map"
  | "payment"
  | "subscription-orders"
  | "logs"
  | "api-usage";

export const STAFF_JOB_TITLES = [
  "总经理",
  "财务总监",
  "技术总监",
  "产品总监",
  "销售总监",
  "区域销售经理",
  "销售主管",
] as const;

export type StaffJobTitle = (typeof STAFF_JOB_TITLES)[number];

export const STAFF_NAV_ITEMS: {
  key: StaffMenuKey;
  href: string;
  label: string;
  superOnly?: boolean;
}[] = [
  { key: "crm", href: "/staff/crm", label: "CRM" },
  { key: "merchants", href: "/staff/merchants", label: "商户管理" },
  { key: "subscription-orders", href: "/staff/subscription-orders", label: "服务订阅订单", superOnly: true },
  { key: "ai", href: "/staff/ai", label: "全局 AI 设置" },
  { key: "employees", href: "/staff/employees", label: "员工列表", superOnly: true },
  { key: "legal", href: "/staff/legal", label: "协议与隐私", superOnly: true },
  { key: "sms", href: "/staff/sms", label: "短信配置", superOnly: true },
  { key: "map", href: "/staff/map", label: "地图设置", superOnly: true },
  { key: "payment", href: "/staff/payment", label: "支付配置", superOnly: true },
  { key: "logs", href: "/staff/logs", label: "运营日志", superOnly: true },
  { key: "api-usage", href: "/staff/api-usage", label: "外部调用统计", superOnly: true },
];

export const STAFF_MENU_OPTIONS = STAFF_NAV_ITEMS.map((item) => ({
  key: item.key,
  label: item.label,
  superOnly: Boolean(item.superOnly),
}));

const ALL_MENU_KEYS = STAFF_NAV_ITEMS.map((i) => i.key);

export function parseStaffMenuPermissions(raw: unknown): StaffMenuKey[] {
  if (!Array.isArray(raw)) return ["crm"];
  const set = new Set(ALL_MENU_KEYS);
  const out = raw.map((v) => String(v).trim()).filter((k): k is StaffMenuKey => set.has(k as StaffMenuKey));
  return out.length ? out : ["crm"];
}

export function allStaffMenuKeys(): StaffMenuKey[] {
  return [...ALL_MENU_KEYS];
}

export function staffNavForUser(opts: { isSuper: boolean; menuPermissions: StaffMenuKey[] }) {
  if (opts.isSuper) return STAFF_NAV_ITEMS;
  const allowed = new Set(opts.menuPermissions);
  return STAFF_NAV_ITEMS.filter((item) => !item.superOnly && allowed.has(item.key));
}

export function isStaffPathAllowed(pathname: string, opts: { isSuper: boolean; menuPermissions: StaffMenuKey[] }): boolean {
  if (pathname.startsWith("/staff/employees/") && pathname !== "/staff/employees") {
    return true;
  }
  const nav = staffNavForUser(opts);
  return nav.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
}
