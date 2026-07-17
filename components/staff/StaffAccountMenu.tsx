"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

type Props = {
  staffId: string | null;
  displayName: string;
  photoUrl: string | null;
  phone: string;
  loggingOut?: boolean;
  onLogout: () => void | Promise<void>;
};

function avatarText(displayName: string, phone: string) {
  const n = displayName.trim();
  if (n) return n.slice(0, 1);
  if (phone.length >= 4) return phone.slice(-2);
  return "员";
}

export function StaffAccountMenu({ staffId, displayName, photoUrl, phone, loggingOut, onLogout }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent | TouchEvent) {
      const el = rootRef.current;
      if (!el || el.contains(e.target as Node)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, [open]);

  const profileHref = staffId ? `/staff/employees/${staffId}` : "/staff/crm";
  const label = displayName.trim() || phone || "员工";

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-100"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-800 text-sm font-medium text-white">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            avatarText(displayName, phone)
          )}
        </span>
        <span className="hidden max-w-[120px] truncate text-sm font-medium text-slate-800 sm:inline">{label}</span>
        <svg className="hidden h-4 w-4 text-slate-400 sm:block" viewBox="0 0 20 20" fill="currentColor" aria-hidden>
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 011.06.02L10 10.94l3.71-3.71a.75.75 0 111.06 1.06l-4.24 4.25a.75.75 0 01-1.06 0L5.21 8.29a.75.75 0 01.02-1.08z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open ? (
        <div
          className="absolute right-0 top-full z-20 mt-1 min-w-[140px] rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
          role="menu"
        >
          <Link
            href={profileHref}
            className="block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            个人信息
          </Link>
          <button
            type="button"
            disabled={loggingOut}
            className="block w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              void onLogout();
            }}
          >
            {loggingOut ? "退出中…" : "退出登录"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
