import type { AppDbClient } from "@/lib/app-db/client";

/** Default owner UUID used by local seed / admin demo session. */
export const DEMO_OWNER_USER_ID = "00000000-0000-4000-8000-000000000001";

export async function getOwnerUserId(client: AppDbClient) {
  const { data, error } = await client.auth.getUser();
  if (error) return null;
  return data.user?.id ?? null;
}
