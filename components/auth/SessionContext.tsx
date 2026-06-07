"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { MerchantProfileField } from "@/lib/merchant/ensure";

export type SessionContextValue = {
  loading: boolean;
  portal: "merchant" | "admin" | null;
  roleName: string;
  roleKey: string | null;
  permissions: string[];
  profileComplete: boolean;
  profileMissing: MerchantProfileField[];
  phoneBound: boolean;
  boundPhone: string | null;
  wechatAccountLabel: string | null;
  requirePhoneBind: boolean;
  blocked: boolean;
  merchant: {
    shop_name?: string;
    contact_name?: string;
    contact_phone?: string;
    address?: string;
  } | null;
  refresh: () => Promise<void>;
};

const defaultValue: SessionContextValue = {
  loading: true,
  portal: null,
  roleName: "商户用户",
  roleKey: null,
  permissions: [],
  profileComplete: true,
  profileMissing: [],
  phoneBound: true,
  boundPhone: null,
  wechatAccountLabel: null,
  requirePhoneBind: false,
  blocked: false,
  merchant: null,
  refresh: async () => undefined,
};

const SessionContext = createContext<SessionContextValue>(defaultValue);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionContextValue>(defaultValue);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session-context", { credentials: "include" });
      if (!res.ok) {
        setState((s) => ({ ...s, loading: false, portal: null }));
        return;
      }
      const j = (await res.json()) as {
        portal?: string;
        roleName?: string;
        roleKey?: string;
        permissions?: string[];
        profileComplete?: boolean;
        profileMissing?: MerchantProfileField[];
        phoneBound?: boolean;
        boundPhone?: string | null;
        wechatAccountLabel?: string | null;
        requirePhoneBind?: boolean;
        blocked?: boolean;
        merchant?: SessionContextValue["merchant"];
      };
      if (j.portal === "admin") {
        setState({
          loading: false,
          portal: "admin",
          roleName: j.roleName ?? "管理员",
          roleKey: j.roleKey ?? null,
          permissions: j.permissions ?? [],
          profileComplete: true,
          profileMissing: [],
          phoneBound: true,
          boundPhone: null,
          wechatAccountLabel: null,
          requirePhoneBind: false,
          blocked: false,
          merchant: null,
          refresh: load,
        });
        return;
      }
      setState({
        loading: false,
        portal: "merchant",
        roleName: j.roleName ?? "商户用户",
        roleKey: j.roleKey ?? null,
        permissions: j.permissions ?? [],
        profileComplete: j.profileComplete ?? false,
        profileMissing: j.profileMissing ?? [],
        phoneBound: j.phoneBound ?? false,
        boundPhone: j.boundPhone ?? null,
        wechatAccountLabel: j.wechatAccountLabel ?? null,
        requirePhoneBind: j.requirePhoneBind ?? false,
        blocked: j.blocked ?? false,
        merchant: j.merchant ?? null,
        refresh: load,
      });
    } catch {
      setState((s) => ({ ...s, loading: false }));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const value = useMemo(() => ({ ...state, refresh: load }), [state, load]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSessionContext() {
  return useContext(SessionContext);
}
