"use client";

import { usePathname, useRouter } from "next/navigation";
import { useMemo } from "react";
import { useVoiceAssistantOptional } from "@/components/merchant/VoiceAssistantContext";
import { filterNavByPermissions, OWNER_DEFAULT_PERMISSIONS, type MerchantMenuKey } from "@/lib/auth/menu-permissions";
import { merchantNavigate } from "@/lib/miniprogram-bridge";
import {
  H5TabIconData,
  H5TabIconInbound,
  H5TabIconMic,
  H5TabIconMine,
  H5TabIconSales,
} from "@/components/layout/H5TabIcons";

type TabDef = {
  key: "dashboard" | "inbound" | "skills" | "settings" | "assistant";
  href: string;
  label: string;
  icon?: "sales" | "inbound" | "data" | "mine" | "assistant";
  center?: boolean;
};

const H5_TABS: TabDef[] = [
  { key: "dashboard", href: "/dashboard", label: "开单", icon: "sales" },
  { key: "inbound", href: "/inbound", label: "入库", icon: "inbound" },
  { key: "assistant", href: "/assistant", label: "对话", icon: "assistant", center: true },
  { key: "skills", href: "/skills", label: "技能", icon: "data" },
  { key: "settings", href: "/settings", label: "我的", icon: "mine" },
];

type Props = {
  permissions: string[];
};

export function MerchantMobileNav({ permissions }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const voice = useVoiceAssistantOptional();

  const allowed = useMemo(() => {
    const effective = permissions.length > 0 ? permissions : [...OWNER_DEFAULT_PERMISSIONS];
    const set = new Set<string>(filterNavByPermissions(effective).map((i) => i.key));
    // 技能页对应原 analytics 权限；对话页对开单/入库用户开放
    if (set.has("analytics")) set.add("skills");
    if (set.has("dashboard") || set.has("inbound")) set.add("assistant");
    return set;
  }, [permissions]);

  const tabs = H5_TABS.filter((t) => allowed.has(t.key));

  function isActive(href: string) {
    const base = href.split("?")[0];
    return pathname === base || pathname.startsWith(`${base}/`);
  }

  function renderIcon(tab: TabDef, active: boolean) {
    const cls = "merchant-bottom-nav__svg";
    switch (tab.icon) {
      case "sales":
        return <H5TabIconSales active={active} className={cls} />;
      case "inbound":
        return <H5TabIconInbound active={active} className={cls} />;
      case "data":
        return <H5TabIconData active={active} className={cls} />;
      case "mine":
        return <H5TabIconMine active={active} className={cls} />;
      default:
        return null;
    }
  }

  return (
    <nav className="merchant-bottom-nav merchant-bottom-nav--h5" aria-label="主导航">
      {tabs.map((tab) => {
        if (tab.center) {
          const active = isActive(tab.href);
          return (
            <button
              key={tab.key}
              type="button"
              className={`merchant-bottom-nav__voice${active ? " merchant-bottom-nav__voice--active" : ""}`}
              aria-label="打开对话助手"
              onClick={(e) => {
                e.preventDefault();
                merchantNavigate("/assistant", router);
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              <span className="merchant-bottom-nav__voice-disc">
                <H5TabIconMic active={active} size={30} className="merchant-bottom-nav__svg" />
              </span>
              <span className="merchant-bottom-nav__voice-label">对话</span>
            </button>
          );
        }
        const active = isActive(tab.href);
        return (
          <button
            key={tab.href}
            type="button"
            onClick={() => {
              if (tab.key === "dashboard" || tab.key === "inbound" || tab.key === "settings") {
                voice?.announceMenu(tab.key as MerchantMenuKey, tab.label);
              }
              if (tab.key === "skills") {
                voice?.announceMenu("analytics" as MerchantMenuKey, tab.label);
              }
              merchantNavigate(tab.href, router);
            }}
            className={`merchant-bottom-nav__item ${active ? "merchant-bottom-nav__item--active" : ""}`}
          >
            {renderIcon(tab, active)}
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}
