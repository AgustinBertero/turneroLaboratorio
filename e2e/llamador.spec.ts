import { expect, test } from "@playwright/test";
import { emitir } from "./helpers.js";

test("llamador llama al siguiente", async ({ page, request }) => {
  const numero = await emitir(request, "A");
  await page.goto("/llamador/demo-sec-1/");
  await expect(page.locator(".ll-actual")).toBeVisible();
  await page.getByRole("button", { name: /Llamar siguiente/ }).click();
  await expect(page.locator(".ll-actual .numero")).toContainText(numero);
});
