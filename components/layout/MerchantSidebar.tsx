"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useVoiceAssistantOptional } from "@/components/merchant/VoiceAssistantContext";
import { MERCHANT_BRAND, MERCHANT_NAV_ICONS } from "@/lib/merchant-nav-icons";
import type { MerchantMenuKey } from "@/lib/auth/menu-permissions";

type NavItem = { key: string; href: string; label: string };

type Props = {
  items: NavItem[];
};

function NavIcon({ menuKey, active }: { menuKey: string; active: boolean }) {
  const src = MERCHANT_NAV_ICONS[menuKey as MerchantMenuKey];
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={`merchant-sidebar__icon ${active ? "merchant-sidebar__icon--active" : ""}`}
      width={18}
      height={18}
    />
  );
}

export function MerchantSidebar({ items }: Props) {
  const pathname = usePathname();
  const voice = useVoiceAssistantOptional();

  return (
    <aside className="merchant-sidebar merchant-desktop-only">
      <div className="merchant-sidebar__brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={MERCHANT_BRAND.logo} alt="" className="merchant-sidebar__logo" width={40} height={40} />
        <div className="min-w-0">
          <p className="merchant-sidebar__brand-title">{MERCHANT_BRAND.title}</p>
          <p className="merchant-sidebar__brand-sub">{MERCHANT_BRAND.subtitle}</p>
        </div>
      </div>
      <nav className="merchant-sidebar__nav">
        {items.map((item) => {
          const pathBase = item.href.split("?")[0];
          const active = pathname === pathBase || pathname.startsWith(`${pathBase}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => voice?.announceMenu(item.key, item.label)}
              onMouseEnter={() => voice?.markMenuHover(item.key)}
              className={`merchant-sidebar__link ${active ? "merchant-sidebar__link--active" : ""}`}
            >
              <NavIcon menuKey={item.key} active={active} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
