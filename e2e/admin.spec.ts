import { expect, test } from "@playwright/test";

test("admin entra con PIN y muestra el dashboard", async ({ page }) => {
  await page.goto("/admin/");
  await page.getByLabel("PIN").fill("123456");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("tab", { name: "Dashboard" })).toBeVisible();
  await expect(page.locator("h2").first()).toContainText("Dashboard");
});
