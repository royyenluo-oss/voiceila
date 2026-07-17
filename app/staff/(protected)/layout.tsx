"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import "@/components/onboarding/onboarding.css";
import { VoiceilaToastProvider } from "@/components/VoiceilaToast";
import { StaffAccountMenu } from "@/components/staff/StaffAccountMenu";
import { isStaffPathAllowed, type StaffMenuKey } from "@/lib/staff/menu-permissions";

type NavItem = { key: StaffMenuKey; href: string; label: string };

export default function StaffProtectedLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [roleName, setRoleName] = useState("超级管理员");
  const [phone, setPhone] = useState("");
  const [staffId, setStaffId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [isSuper, setIsSuper] = useState(true);
  const [navItems, setNavItems] = useState<NavItem[]>([]);
  const [menuPermissions, setMenuPermissions] = useState<StaffMenuKey[]>([]);

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/auth/session-context", { credentials: "include" });
        const j = (await r.json()) as {
          portal?: string;
          adminRole?: string;
          roleName?: string;
          adminPhone?: string;
          adminStaffId?: string | null;
          adminDisplayName?: string | null;
          adminPhotoUrl?: string | null;
          isSuper?: boolean;
          staffNavItems?: NavItem[];
          staffMenuPermissions?: StaffMenuKey[];
        };
        if (j.portal !== "admin") {
          router.replace("/staff/login");
          return;
        }
        const superUser = j.isSuper ?? j.adminRole === "super";
        setIsSuper(superUser);
        setRoleName(j.roleName ?? (superUser ? "超级管理员" : "员工"));
        setPhone(j.adminPhone ?? "");
        setStaffId(j.adminStaffId ?? null);
        setDisplayName(j.adminDisplayName ?? j.roleName ?? "");
        setPhotoUrl(j.adminPhotoUrl ?? null);
        setNavItems(j.staffNavItems ?? []);
        setMenuPermissions(j.staffMenuPermissions ?? ["crm"]);
      } catch {
        router.replace("/staff/login");
      }
    })();
  }, [router, pathname]);

  useEffect(() => {
    if (!navItems.length) return;
    if (
      !isStaffPathAllowed(pathname, {
        isSuper,
        menuPermissions,
      })
    ) {
      router.replace(navItems[0]?.href ?? "/staff/crm");
    }
  }, [pathname, navItems, isSuper, menuPermissions, router]);

  const activeNav = useMemo(() => navItems, [navItems]);

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/admin-login", { method: "DELETE", credentials: "include" });
    setLoggingOut(false);
    router.replace("/staff/login");
    router.refresh();
  }

  return (
    <VoiceilaToastProvider>
      <main className="min-h-screen bg-slate-100">
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
            <div>
              <h1 className="text-base font-semibold text-slate-900 md:text-lg">智弘选 · 员工后台</h1>
              <p className="text-xs text-slate-500">{roleName}</p>
            </div>
            <StaffAccountMenu
              staffId={staffId}
              displayName={displayName}
              photoUrl={photoUrl}
              phone={phone}
              loggingOut={loggingOut}
              onLogout={handleLogout}
            />
          </div>
        </header>
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 py-4 md:grid-cols-[200px_1fr]">
          <aside className="rounded-xl bg-white p-3 shadow-sm">
            <nav className="space-y-1">
              {activeNav.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`block rounded-lg px-3 py-2 text-sm ${active ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"}`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </aside>
          <section className="rounded-xl bg-white p-4 shadow-sm md:p-6">{children}</section>
        </div>
      </main>
    </VoiceilaToastProvider>
  );
}
