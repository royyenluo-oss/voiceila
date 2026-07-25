"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createAppDbClient } from "@/lib/app-db/client";
import { SessionProvider } from "@/components/auth/SessionContext";
import { VoiceilaToastProvider } from "@/components/VoiceilaToast";
import { StoreSwitcher } from "@/components/layout/StoreSwitcher";
import { MerchantAccountMenu } from "@/components/layout/MerchantAccountMenu";
import { MerchantMobileNav } from "@/components/layout/MerchantMobileNav";
import { MerchantSidebar } from "@/components/layout/MerchantSidebar";
import { PhoneBindGate } from "@/components/login/PhoneBindGate";
import { OnboardingGate } from "@/components/onboarding/OnboardingGate";
import type { OnboardingGateSnapshot } from "@/lib/auth/onboarding-gate-server";
import type { MerchantSessionSnapshot } from "@/lib/auth/session-context-server";
import { MerchantProfileGate } from "@/components/merchant/MerchantProfileGate";
import { VoiceAssistantProvider } from "@/components/merchant/VoiceAssistantContext";
import { H5VoiceProvider } from "@/components/h5/H5VoiceProvider";
import { BillingQuotaListener } from "@/components/billing/BillingQuotaListener";
import {
  MerchantAssistantToggle,
  MerchantVoiceToggle,
} from "@/components/merchant/MerchantAiAssistant";
import { filterNavByPermissions, OWNER_DEFAULT_PERMISSIONS } from "@/lib/auth/menu-permissions";
import { useSessionContext } from "@/components/auth/SessionContext";
import { isH5TabRoute, shouldShowH5BottomNav } from "@/lib/merchant/h5-shell-routes";
import "@/components/layout/merchant-account-menu.css";
import "@/components/merchant/merchant-theme.css";
import "@/components/h5/h5-page.css";

const MerchantAiAssistant = dynamic(
  () => import("@/components/merchant/MerchantAiAssistant").then((m) => ({ default: m.MerchantAiAssistant })),
  { ssr: false }
);

function ProtectedLayoutInner({
  children,
  onboarding,
}: {
  children: React.ReactNode;
  onboarding: OnboardingGateSnapshot;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const supabase = useMemo(() => createAppDbClient(), []);
  const [loggingOut, setLoggingOut] = useState(false);
  const { permissions: rawPermissions } = useSessionContext();

  const hideMobileTopbar = isH5TabRoute(pathname);
  const showBottomNav = shouldShowH5BottomNav(pathname);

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
        <OnboardingGate snapshot={onboarding}>
        <MerchantProfileGate>
          <VoiceAssistantProvider>
            <H5VoiceProvider>
            <main
              className={`merchant-shell merchant-shell--mobile-nav min-h-screen ${hideMobileTopbar ? "merchant-shell--h5-nav bg-white" : "bg-white"}${showBottomNav ? "" : " merchant-shell--no-bottom-nav"}`}
            >
              <div className="merchant-shell__inner mx-auto grid max-w-[min(100%,1920px)] grid-cols-1 gap-4 md:grid-cols-[240px_1fr] md:px-4 md:py-4">
                <MerchantSidebar items={navItems.map((item) => ({ key: item.key, href: item.href, label: item.label }))} />

                <div className="min-w-0">
                  <div className="merchant-topbar merchant-topbar--desktop">
                    <div className="merchant-topbar__left">{topbarControls}</div>
                    <StoreSwitcher />
                    <MerchantAccountMenu onLogout={handleLogout} loggingOut={loggingOut} />
                  </div>

                  {!hideMobileTopbar ? (
                    <div className="merchant-topbar merchant-topbar--mobile-only">
                      <StoreSwitcher />
                      <MerchantAccountMenu onLogout={handleLogout} loggingOut={loggingOut} />
                    </div>
                  ) : null}

                  <section className={`merchant-content ${hideMobileTopbar ? "merchant-content--h5-page" : ""}`}>{children}</section>
                </div>
              </div>

              {showBottomNav ? <MerchantMobileNav permissions={permissions.map(String)} /> : null}
              <MerchantAiAssistant />
              <BillingQuotaListener />
            </main>
            </H5VoiceProvider>
          </VoiceAssistantProvider>
        </MerchantProfileGate>
        </OnboardingGate>
      </PhoneBindGate>
    </VoiceilaToastProvider>
  );
}

export default function ProtectedLayoutClient({
  children,
  onboarding,
  initialSession,
}: {
  children: React.ReactNode;
  onboarding: OnboardingGateSnapshot;
  initialSession: MerchantSessionSnapshot | null;
}) {
  return (
    <SessionProvider initialSession={initialSession}>
      <ProtectedLayoutInner onboarding={onboarding}>{children}</ProtectedLayoutInner>
    </SessionProvider>
  );
}
