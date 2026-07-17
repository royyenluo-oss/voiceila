import { expect, test } from "@playwright/test";

test.describe("wechat H5 compatibility", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.38",
  });

  test("login page hides wechat scan in MicroMessenger", async ({ page }) => {
    await page.goto("/login");
    await expect(page.locator("body")).toBeVisible();
    const scanBtn = page.getByText(/微信扫码|扫码登录/);
    await expect(scanBtn).toHaveCount(0);
  });
});
