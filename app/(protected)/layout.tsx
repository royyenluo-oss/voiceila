"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createAppDbClient } from "@/lib/app-db/client";
import { SessionProvider, useSessionContext } from "@/components/auth/SessionContext";
import { VoiceilaToastProvider } from "@/components/VoiceilaToast";
import { StoreSwitcher } from "@/components/layout/StoreSwitcher";
import { PhoneBindGate } from "@/components/login/PhoneBindGate";
import { MerchantProfileGate } from "@/components/merchant/MerchantProfileGate";
import { filterNavByPermissions, OWNER_DEFAULT_PERMISSIONS } from "@/lib/auth/menu-permissions";

function ProtectedLayoutInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const [loggingOut, setLoggingOut] = useState(false);
  const { roleName, permissions: rawPermissions } = useSessionContext();

  const permissions = useMemo(
    () => (rawPermissions.length > 0 ? rawPermissions : [...OWNER_DEFAULT_PERMISSIONS]),
    [rawPermissions]
  );

  const navItems = useMemo(() => filterNavByPermissions(permissions), [permissions]);

  async function handleLogout() {
    setLoggingOut(true);
    await supabase.auth.signOut();
    setLoggingOut(false);
    router.replace("/");
    router.refresh();
  }

  return (
    <VoiceilaToastProvider>
      <PhoneBindGate>
      <MerchantProfileGate>
        <main className="min-h-screen bg-gradient-to-br from-pink-50 to-indigo-50">
          <header className="sticky top-0 z-10 border-b border-white/60 bg-white/90 backdrop-blur">
            <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
              <div>
                <h1 className="text-base font-semibold text-gray-800 md:text-lg">Voiceila进销存</h1>
                <p className="text-xs text-indigo-600">当前角色：{roleName}</p>
              </div>
              <div className="flex items-center gap-2">
                <StoreSwitcher />
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-gray-700 transition hover:bg-gray-50 disabled:opacity-60"
                >
                  {loggingOut ? "退出中..." : "退出登录"}
                </button>
              </div>
            </div>
          </header>

          <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 py-4 md:grid-cols-[220px_1fr]">
            <aside className="rounded-2xl bg-white p-3 shadow-sm">
              <nav className="grid grid-cols-2 gap-2 md:grid-cols-1">
                {navItems.map((item) => {
                  const pathBase = item.href.split("?")[0];
                  const active = pathname === pathBase || pathname.startsWith(`${pathBase}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`rounded-lg px-3 py-2 text-sm transition ${
                        active ? "bg-indigo-600 text-white" : "text-gray-700 hover:bg-indigo-50 hover:text-indigo-700"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </aside>
            <section className="rounded-2xl bg-white p-4 shadow-sm md:p-6">{children}</section>
          </div>
        </main>
      </MerchantProfileGate>
      </PhoneBindGate>
    </VoiceilaToastProvider>
  );
}

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <ProtectedLayoutInner>{children}</ProtectedLayoutInner>
    </SessionProvider>
  );
}
