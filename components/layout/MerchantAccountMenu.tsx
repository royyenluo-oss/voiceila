"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createAppDbClient } from "@/lib/app-db/client";
import { useSessionContext } from "@/components/auth/SessionContext";

type Props = {
  onLogout?: () => void | Promise<void>;
  loggingOut?: boolean;
};

function maskPhone(phone: string) {
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

function avatarLabel(phone: string | null, name: string | null) {
  if (name?.trim()) return name.trim().slice(0, 1).toUpperCase();
  if (phone && phone.length >= 4) return phone.slice(-2);
  return "商";
}

export function MerchantAccountMenu({ onLogout, loggingOut }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createAppDbClient(), []);
  const { roleName, boundPhone, wechatAccountLabel, merchant } = useSessionContext();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const [localLoggingOut, setLocalLoggingOut] = useState(false);

  const displayPhone = boundPhone ?? merchant?.contact_phone ?? null;
  const avatarText = avatarLabel(displayPhone, merchant?.contact_name ?? null);
  const busy = loggingOut || localLoggingOut;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent | TouchEvent) {
      const el = rootRef.current;
      if (!el || el.contains(e.target as Node)) return;
      setOpen(false);
      setSecurityOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  async function handleLogout() {
    if (busy) return;
    if (onLogout) {
      await onLogout();
      return;
    }
    setLocalLoggingOut(true);
    await supabase.auth.signOut();
    setLocalLoggingOut(false);
    router.replace("/");
    router.refresh();
  }

  function toggleMenu() {
    setOpen((prev) => {
      if (prev) setSecurityOpen(false);
      return !prev;
    });
  }

  return (
    <div ref={rootRef} className="merchant-account-menu">
      <button
        type="button"
        className="merchant-account-menu__avatar"
        aria-label="账号菜单"
        aria-expanded={open}
        onClick={toggleMenu}
      >
        <span className="merchant-account-menu__avatar-text">{avatarText}</span>
      </button>

      {open ? (
        <div className="merchant-account-menu__panel" role="menu">
          {!securityOpen ? (
            <>
              <button
                type="button"
                className="merchant-account-menu__item"
                onClick={() => setSecurityOpen(true)}
              >
                账号安全
              </button>
              <div className="merchant-account-menu__meta">
                <span className="merchant-account-menu__meta-label">角色</span>
                <span className="merchant-account-menu__meta-value">{roleName}</span>
              </div>
              <button
                type="button"
                className="merchant-account-menu__item merchant-account-menu__item--danger"
                disabled={busy}
                onClick={() => void handleLogout()}
              >
                {busy ? "退出中…" : "退出登录"}
              </button>
            </>
          ) : (
            <div className="merchant-account-menu__security">
              <button
                type="button"
                className="merchant-account-menu__back"
                onClick={() => setSecurityOpen(false)}
              >
                ← 返回
              </button>
              <p className="merchant-account-menu__security-title">账号安全</p>
              <dl className="merchant-account-menu__security-list">
                <div>
                  <dt>绑定手机号</dt>
                  <dd>{displayPhone ? maskPhone(displayPhone) : "未绑定"}</dd>
                </div>
                {wechatAccountLabel ? (
                  <div>
                    <dt>微信号</dt>
                    <dd>{wechatAccountLabel}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
