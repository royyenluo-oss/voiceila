import type { NextRequest } from "next/server";
import { getPool } from "@/lib/db/pool";
import { isAdminPortalLoggedIn, getAdminPhoneFromRequest } from "./admin-session";
import {
  getPlatformAdminByPhone,
  type PlatformAdminRole,
} from "@/lib/platform/admin-registry";

export function isPlatformAdminFromRequest(req: NextRequest): boolean {
  return isAdminPortalLoggedIn(req);
}

export async function getAdminContextFromRequest(req: NextRequest): Promise<{
  phone: string;
  role: PlatformAdminRole;
  isSuper: boolean;
} | null> {
  if (!isAdminPortalLoggedIn(req)) return null;
  const phone = getAdminPhoneFromRequest(req);
  if (!phone) return null;
  try {
    const pool = getPool();
    const row = await getPlatformAdminByPhone(pool, phone);
    if (!row?.is_active) return null;
    return { phone: row.phone, role: row.role, isSuper: row.role === "super" };
  } catch {
    return { phone, role: "super", isSuper: true };
  }
}

export async function requireSuperAdmin(req: NextRequest): Promise<boolean> {
  const ctx = await getAdminContextFromRequest(req);
  return ctx?.isSuper === true;
}
