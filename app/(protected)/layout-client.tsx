"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createAppDbClient } from "@/lib/app-db/client";
import { SessionProvider } from "@/components/auth/SessionContext";
import { VoiceilaToastProvider } from "@/components/VoiceilaToast";
import { StoreSwitcher } from "@/components/layout/StoreSwitcher";
import { MerchantAccountMenu } from "@/components/layout/MerchantAccountMenu";
import { MerchantMobileNav } from "@/components/layout/MerchantMobileNav";
import { MerchantSidebar } from "@/components/layout/MerchantSidebar";
import { PhoneBindGate } from "@/components/login/PhoneBindGate";
import { MerchantProfileGate } from "@/components/merchant/MerchantProfileGate";
import { VoiceAssistantProvider } from "@/components/merchant/VoiceAssistantContext";
import {
  MerchantAssistantToggle,
  MerchantVoiceToggle,
} from "@/components/merchant/MerchantAiAssistant";
import { filterNavByPermissions, OWNER_DEFAULT_PERMISSIONS } from "@/lib/auth/menu-permissions";
import { useSessionContext } from "@/components/auth/SessionContext";
import "@/components/layout/merchant-account-menu.css";
import "@/components/merchant/merchant-theme.css";

const MerchantAiAssistant = dynamic(
  () => import("@/components/merchant/MerchantAiAssistant").then((m) => ({ default: m.MerchantAiAssistant })),
  { ssr: false }
);

function ProtectedLayoutInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const [loggingOut, setLoggingOut] = useState(false);
  const { permissions: rawPermissions } = useSessionContext();

  const permissions = useMemo(
    () => (rawPermissions.length > 0 ? rawPermissions : [...OWNER_DEFAULT_PERMISSIONS]),
    [rawPermissions],
  );

  const navItems = useMemo(() => filterNavByPermissions(permissions), [permissions]);

  async function handleLogout() {
    setLoggingOut(true);
    await supabase.auth.signOut();
    setLoggingOut(false);
    router.replace("/");
    router.refresh();
  }

  const topbarControls = (
    <>
      <MerchantVoiceToggle />
      <MerchantAssistantToggle />
    </>
  );

  return (
    <VoiceilaToastProvider>
      <PhoneBindGate>
        <MerchantProfileGate>
          <VoiceAssistantProvider>
            <main className="merchant-shell merchant-shell--mobile-nav min-h-screen bg-[#fff8f5]">
              <div className="merchant-shell__inner mx-auto grid max-w-[min(100%,1920px)] grid-cols-1 gap-4 md:grid-cols-[240px_1fr] md:px-4 md:py-4">
                <MerchantSidebar items={navItems.map((item) => ({ key: item.key, href: item.href, label: item.label }))} />

                <div className="min-w-0">
                  <div className="merchant-topbar merchant-topbar--desktop">
                    <div className="merchant-topbar__left">{topbarControls}</div>
                    <StoreSwitcher />
                    <MerchantAccountMenu onLogout={handleLogout} loggingOut={loggingOut} />
                  </div>

                  <div className="merchant-topbar merchant-topbar--mobile-only">
                    <StoreSwitcher />
                    <MerchantAccountMenu onLogout={handleLogout} loggingOut={loggingOut} />
                  </div>

                  <section className="merchant-content">{children}</section>
                </div>
              </div>

              <MerchantMobileNav permissions={permissions.map(String)} />
              <MerchantAiAssistant />
            </main>
          </VoiceAssistantProvider>
        </MerchantProfileGate>
      </PhoneBindGate>
    </VoiceilaToastProvider>
  );
}

export default function ProtectedLayoutClient({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ProtectedLayoutInner>{children}</ProtectedLayoutInner>
    </SessionProvider>
  );
}
