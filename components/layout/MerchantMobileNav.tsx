"use client";

import { usePathname, useRouter } from "next/navigation";
import { useMemo } from "react";
import { useH5VoiceOptional } from "@/components/h5/H5VoiceProvider";
import { useVoiceAssistantOptional } from "@/components/merchant/VoiceAssistantContext";
import { filterNavByPermissions, OWNER_DEFAULT_PERMISSIONS, type MerchantMenuKey } from "@/lib/auth/menu-permissions";
import { merchantNavigate } from "@/lib/miniprogram-bridge";

type TabDef = {
  key: "dashboard" | "inbound" | "analytics" | "settings" | "voice";
  href: string;
  label: string;
  icon?: "sales" | "inbound" | "data" | "mine" | "voice";
  center?: boolean;
};

const H5_TABS: TabDef[] = [
  { key: "dashboard", href: "/dashboard", label: "开单", icon: "sales" },
  { key: "inbound", href: "/inbound", label: "入库", icon: "inbound" },
  { key: "voice", href: "#", label: "语音", icon: "voice", center: true },
  { key: "analytics", href: "/analytics", label: "数据", icon: "data" },
  { key: "settings", href: "/settings", label: "我的", icon: "mine" },
];

const TAB_ICONS: Record<string, { active: string; inactive: string }> = {
  inbound: { active: "/h5-mine/tab-inbound-active.png", inactive: "/h5-mine/tab-inbound.png" },
  data: { active: "/h5-mine/tab-data-active.png", inactive: "/h5-mine/tab-data.png" },
  mine: { active: "/h5-mine/tab-mine-active.png", inactive: "/h5-mine/tab-mine.png" },
};

type Props = {
  permissions: string[];
};

export function MerchantMobileNav({ permissions }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const voice = useVoiceAssistantOptional();
  const h5Voice = useH5VoiceOptional();

  const allowed = useMemo(() => {
    const effective = permissions.length > 0 ? permissions : [...OWNER_DEFAULT_PERMISSIONS];
    return new Set(filterNavByPermissions(effective).map((i) => i.key));
  }, [permissions]);

  const tabs = H5_TABS.filter((t) => {
    if (t.key === "voice") return true;
    return (allowed as Set<string>).has(t.key);
  });

  function isActive(href: string) {
    if (href === "#") return false;
    const base = href.split("?")[0];
    return pathname === base || pathname.startsWith(`${base}/`);
  }

  function renderIcon(tab: TabDef, active: boolean) {
    if (tab.icon === "sales") {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/h5-order/tab-sales.png"
          alt=""
          className={`merchant-bottom-nav__icon ${active ? "merchant-bottom-nav__icon--active" : "merchant-bottom-nav__icon--inactive"}`}
          width={24}
          height={24}
        />
      );
    }
    const pair = tab.icon ? TAB_ICONS[tab.icon] : null;
    if (pair) {
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={active ? pair.active : pair.inactive} alt="" className="merchant-bottom-nav__icon" width={24} height={24} />
      );
    }
    return null;
  }

  const recording = h5Voice?.recording ?? false;
  const voiceBusy = h5Voice != null && h5Voice.phase !== "idle";

  return (
    <nav className="merchant-bottom-nav merchant-bottom-nav--h5" aria-label="主导航">
      {tabs.map((tab) => {
        if (tab.center) {
          return (
            <button
              key={tab.key}
              type="button"
              className={`merchant-bottom-nav__voice${recording ? " merchant-bottom-nav__voice--recording" : ""}${voiceBusy && !recording ? " merchant-bottom-nav__voice--busy" : ""}`}
              aria-label={recording ? "点击停止录音" : "点击开始语音"}
              disabled={voiceBusy && !recording}
              onClick={(e) => {
                e.preventDefault();
                h5Voice?.toggleVoice();
              }}
              onContextMenu={(e) => e.preventDefault()}
            >
              {recording ? (
                <span className="merchant-bottom-nav__voice-stop" aria-hidden>
                  停
                </span>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/h5-order/tab-voice-center.png" alt="" width={60} height={60} draggable={false} />
              )}
            </button>
          );
        }
        const active = isActive(tab.href);
        return (
          <button
            key={tab.href}
            type="button"
            onClick={() => {
              if (tab.key !== "voice") voice?.announceMenu(tab.key as MerchantMenuKey, tab.label);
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
