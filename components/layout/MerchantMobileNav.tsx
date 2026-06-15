"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { useVoiceAssistantOptional } from "@/components/merchant/VoiceAssistantContext";
import { filterNavByPermissions, OWNER_DEFAULT_PERMISSIONS } from "@/lib/auth/menu-permissions";
import { MERCHANT_NAV_ICONS } from "@/lib/merchant-nav-icons";
import type { MerchantMenuKey } from "@/lib/auth/menu-permissions";

const PRIMARY_KEYS: MerchantMenuKey[] = ["dashboard", "inbound", "inventory", "members", "orders"];

const PRIMARY_LABELS: Partial<Record<MerchantMenuKey, string>> = {
  dashboard: "开单",
  inbound: "入库",
  inventory: "库存",
  members: "会员",
  orders: "历史",
};

type Props = {
  permissions: string[];
};

/** 移动端「更多」中隐藏：复杂且易误点；统计保留入口 */
const MOBILE_MORE_SKIP: MerchantMenuKey[] = ["migrate"];

export function MerchantMobileNav({ permissions }: Props) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const voice = useVoiceAssistantOptional();

  const navItems = useMemo(() => {
    const effective = permissions.length > 0 ? permissions : [...OWNER_DEFAULT_PERMISSIONS];
    return filterNavByPermissions(effective);
  }, [permissions]);

  const primaryItems = navItems.filter((item) => PRIMARY_KEYS.includes(item.key));
  const moreItems = navItems.filter((item) => !PRIMARY_KEYS.includes(item.key) && !MOBILE_MORE_SKIP.includes(item.key));

  function isActive(href: string) {
    const base = href.split("?")[0];
    return pathname === base || pathname.startsWith(`${base}/`);
  }

  const moreActive = moreItems.some((item) => isActive(item.href));

  return (
    <>
      <nav className="merchant-bottom-nav" aria-label="主导航">
        {primaryItems.map((item) => {
          const active = isActive(item.href);
          const short = PRIMARY_LABELS[item.key] ?? item.label.slice(0, 2);
          const icon = MERCHANT_NAV_ICONS[item.key];
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => voice?.announceMenu(item.key, item.label)}
              onMouseEnter={() => voice?.markMenuHover(item.key)}
              className={`merchant-bottom-nav__item ${active ? "merchant-bottom-nav__item--active" : ""}`}
            >
              {icon ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={icon}
                  alt=""
                  className={`merchant-bottom-nav__icon ${active ? "merchant-bottom-nav__icon--active" : ""}`}
                  width={20}
                  height={20}
                />
              ) : null}
              {short}
            </Link>
          );
        })}
        {moreItems.length > 0 ? (
          <button
            type="button"
            className={`merchant-bottom-nav__item ${moreActive ? "merchant-bottom-nav__item--active" : ""}`}
            onClick={() => setMoreOpen(true)}
          >
            <span className="merchant-bottom-nav__more-dot" aria-hidden />
            更多
          </button>
        ) : null}
      </nav>

      {moreOpen ? (
        <div className="merchant-more-sheet" onClick={() => setMoreOpen(false)} role="presentation">
          <div className="merchant-more-sheet__panel" onClick={(e) => e.stopPropagation()} role="dialog">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900">全部功能</h3>
              <button type="button" className="merchant-btn-ghost" onClick={() => setMoreOpen(false)}>
                关闭
              </button>
            </div>
            <div className="merchant-more-sheet__grid">
              {moreItems.map((item) => {
                const active = isActive(item.href);
                const icon = MERCHANT_NAV_ICONS[item.key];
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`merchant-more-sheet__link ${active ? "merchant-more-sheet__link--active" : ""}`}
                    onClick={() => {
                      setMoreOpen(false);
                      voice?.announceMenu(item.key, item.label);
                    }}
                    onMouseEnter={() => voice?.markMenuHover(item.key)}
                  >
                    {icon ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={icon} alt="" width={22} height={22} className="mb-0.5 opacity-80" />
                    ) : null}
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
