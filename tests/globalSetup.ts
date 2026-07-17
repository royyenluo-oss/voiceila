import { spawnSync } from "node:child_process";
import path from "node:path";

export default async function globalSetup() {
  const root = process.cwd();
  const r = spawnSync("node", ["scripts/setup-test-db.mjs"], {
    cwd: root,
    stdio: "inherit",
    env: { ...process.env, APP_DATA_ENV: "test" },
  });
  if (r.status !== 0) {
    throw new Error("setup-test-db failed");
  }
  return async () => {};
}
