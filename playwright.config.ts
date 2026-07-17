import { defineConfig, devices } from "@playwright/test";
import "./tests/setup/env";

/** 默认 3001，避免与 PM2 生产进程（3000）冲突；可用 E2E_PORT 覆盖 */
const e2ePort = process.env.E2E_PORT ?? "3001";
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://127.0.0.1:${e2ePort}`;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 720 } } },
    {
      name: "mobile-h5",
      use: { ...devices["Pixel 5"], viewport: { width: 390, height: 844 } },
    },
    {
      name: "wechat-ua",
      use: {
        ...devices["Pixel 5"],
        viewport: { width: 390, height: 844 },
        userAgent:
          "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.38",
      },
    },
  ],
  webServer: process.env.PLAYWRIGHT_SKIP_WEBSERVER
    ? undefined
    : {
        command: `npm run dev -- -p ${e2ePort} -H 127.0.0.1`,
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
        env: {
          ...process.env,
          DATABASE_URL: process.env.DATABASE_URL_TEST ?? process.env.DATABASE_URL ?? "",
          APP_DATA_ENV: "test",
          NODE_ENV: "development",
          NEXT_PUBLIC_ENABLE_MAGIC_LOGIN: process.env.NEXT_PUBLIC_ENABLE_MAGIC_LOGIN ?? "1",
          VOICEILA_MAGIC_PHONE: process.env.VOICEILA_MAGIC_PHONE ?? "13800138000",
          VOICEILA_MAGIC_CODE: process.env.VOICEILA_MAGIC_CODE ?? "888888",
        },
      },
});
