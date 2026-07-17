"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { VoiceilaToastProvider } from "@/components/VoiceilaToast";

const BASE_NAV = [
  { href: "/admin/merchants", label: "商户管理", roles: ["super", "regular"] as const },
  { href: "/admin/ai", label: "全局 AI 设置", roles: ["super", "regular"] as const },
];

const SUPER_NAV = [
  { href: "/admin/admins", label: "管理员账号", roles: ["super"] as const },
  { href: "/admin/legal", label: "协议与隐私", roles: ["super"] as const },
  { href: "/admin/sms", label: "短信配置", roles: ["super"] as const },
  { href: "/admin/map", label: "地图设置", roles: ["super"] as const },
  { href: "/admin/payment", label: "支付配置", roles: ["super"] as const },
  { href: "/admin/logs", label: "运营日志", roles: ["super"] as const },
  { href: "/admin/api-usage", label: "外部调用统计", roles: ["super"] as const },
];

export default function AdminProtectedLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [role, setRole] = useState<"super" | "regular">("super");
  const [roleName, setRoleName] = useState("超级管理员");
  const [phone, setPhone] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/auth/session-context", { credentials: "include" });
        const j = (await r.json()) as {
          portal?: string;
          adminRole?: string;
          roleName?: string;
          adminPhone?: string;
        };
        if (j.portal !== "admin") {
          router.replace("/admin/login");
          return;
        }
        setRole(j.adminRole === "regular" ? "regular" : "super");
        setRoleName(j.roleName ?? "管理员");
        setPhone(j.adminPhone ?? "");
      } catch {
        router.replace("/admin/login");
      }
    })();
  }, [router]);

  const navItems = useMemo(() => {
    const all = [...BASE_NAV, ...SUPER_NAV];
    return all.filter((item) => (item.roles as readonly string[]).includes(role));
  }, [role]);

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/admin-login", { method: "DELETE", credentials: "include" });
    setLoggingOut(false);
    router.replace("/admin/login");
    router.refresh();
  }

  return (
    <VoiceilaToastProvider>
      <main className="min-h-screen bg-slate-100">
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
            <div>
              <h1 className="text-base font-semibold text-slate-900 md:text-lg">Voiceila 管理后台</h1>
              <p className="text-xs text-slate-500">
                {roleName}
                {phone ? ` · ${phone}` : ""}
                <span className="ml-2 text-amber-600">1 小时无操作将自动退出</span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700"
            >
              {loggingOut ? "退出中…" : "退出登录"}
            </button>
          </div>
        </header>
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 py-4 md:grid-cols-[200px_1fr]">
          <aside className="rounded-xl bg-white p-3 shadow-sm">
            <nav className="space-y-1">
              {navItems.map((item) => {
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
