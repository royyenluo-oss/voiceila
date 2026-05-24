/**
 * Server-only database URL resolution.
 * - Prefer DATABASE_URL when set (simplest for local dev).
 * - Otherwise APP_DATA_ENV selects DATABASE_URL_LOCAL | DATABASE_URL_TEST | DATABASE_URL_PRODUCTION.
 */
export type AppDataEnv = "local" | "test" | "production";

export function resolveDatabaseUrl(): string | null {
  const direct = process.env.DATABASE_URL?.trim();
  if (direct) return direct;

  const env = (process.env.APP_DATA_ENV ?? "local").toLowerCase() as AppDataEnv;
  if (env === "test") return process.env.DATABASE_URL_TEST?.trim() || null;
  if (env === "production") return process.env.DATABASE_URL_PRODUCTION?.trim() || null;
  return process.env.DATABASE_URL_LOCAL?.trim() || null;
}
