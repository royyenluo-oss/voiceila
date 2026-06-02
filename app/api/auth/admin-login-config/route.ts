import { getPool } from "@/lib/db/pool";
import { isSmsServiceActive } from "@/lib/system-config";

export type AdminLoginConfigResponse = {
  mode: "fixed" | "sms";
  smsEnabled: boolean;
  allowedPhones: readonly string[];
};

export async function GET() {
  const pool = getPool();
  let smsActive = false;
  try {
    const { getSystemConfig } = await import("@/lib/system-config");
    const cfg = await getSystemConfig(pool);
    smsActive = isSmsServiceActive(cfg);
  } catch {
    smsActive = false;
  }

  const { getSuperAdminPhones } = await import("@/lib/auth/super-admin");

  return Response.json({
    mode: smsActive ? "sms" : "fixed",
    smsEnabled: smsActive,
    allowedPhones: getSuperAdminPhones(),
  } satisfies AdminLoginConfigResponse);
}
