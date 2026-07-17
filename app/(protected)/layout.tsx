import { redirect } from "next/navigation";
import ProtectedLayoutClient from "./layout-client";
import { getOnboardingGateSnapshot } from "@/lib/auth/onboarding-gate-server";
import { getServerMerchantSessionSnapshot } from "@/lib/auth/session-context-server";

export const dynamic = "force-dynamic";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const onboarding = await getOnboardingGateSnapshot();
  if (!onboarding.authenticated) {
    redirect("/login");
  }

  const initialSession = await getServerMerchantSessionSnapshot();

  return (
    <ProtectedLayoutClient onboarding={onboarding} initialSession={initialSession}>
      {children}
    </ProtectedLayoutClient>
  );
}
