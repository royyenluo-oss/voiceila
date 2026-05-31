"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/** 微信登录未绑定手机时，进入业务页面前跳转绑定页 */
export function PhoneBindGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === "/bind-phone") return;
    void (async () => {
      try {
        const r = await fetch("/api/auth/bind-phone/status", { credentials: "include" });
        const j = (await r.json()) as { requireBind?: boolean };
        if (r.ok && j.requireBind) router.replace("/bind-phone");
      } catch {
        /* ignore */
      }
    })();
  }, [pathname, router]);

  return <>{children}</>;
}
