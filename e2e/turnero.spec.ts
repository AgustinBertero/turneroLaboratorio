import { expect, test } from "@playwright/test";

test("turnero emite un ticket", async ({ page }) => {
  await page.goto("/turnero/");
  await page.getByRole("button", { name: /Particulares/ }).click();
  await expect(page.locator(".overlay")).toBeVisible();
  await expect(page.locator(".overlay .numero")).toContainText(/C-\d{3}/);
});
