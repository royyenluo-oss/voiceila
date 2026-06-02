import { Pool } from "pg";
import { resolveDatabaseUrl } from "./env";

const g = globalThis as unknown as { __voiceilaPgPool?: Pool };

export function getPool(): Pool {
  const url = resolveDatabaseUrl();
  if (!url) {
    throw new Error(
      "Missing database URL: set DATABASE_URL, or APP_DATA_ENV with DATABASE_URL_LOCAL / DATABASE_URL_TEST / DATABASE_URL_PRODUCTION."
    );
  }
  if (!g.__voiceilaPgPool) {
    g.__voiceilaPgPool = new Pool({
      connectionString: url,
      max: Number(process.env.PG_POOL_MAX ?? 8),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      allowExitOnIdle: true,
    });
  }
  return g.__voiceilaPgPool;
}
