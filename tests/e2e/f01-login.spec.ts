import { expect, test } from "@playwright/test";

test.describe("F-01 login", () => {
  test("login page loads", async ({ page }) => {
    await page.goto("/login");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.locator("body")).toBeVisible();
  });

  test("magic login reaches store-select or dashboard", async ({ page }) => {
    const magicOn = process.env.NEXT_PUBLIC_ENABLE_MAGIC_LOGIN === "1";
    test.skip(!magicOn, "需在 .env.test 中设置 NEXT_PUBLIC_ENABLE_MAGIC_LOGIN=1");
    await page.goto("/login");
    await page.getByRole("textbox", { name: "手机号" }).fill("13800138000");
    await page.getByRole("textbox", { name: "验证码" }).fill("888888");
    await page.getByRole("checkbox").check();
    const submit = page.locator("button.login-submit");
    await expect(submit).toBeEnabled();
    await submit.click();
    await page.waitForURL(/\/(store-select|dashboard)/, { timeout: 30_000 });
    expect(page.url()).toMatch(/\/(store-select|dashboard)/);
  });
});
