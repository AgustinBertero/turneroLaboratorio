import { expect, test } from "@playwright/test";
import { boxId, emitir } from "./helpers.js";

test("sala muestra el turno llamado", async ({ page, request }) => {
  const numero = await emitir(request, "B");
  const sec = await boxId(request, "demo-sec-1");
  const callRes = await request.post(`/api/boxes/${sec}/llamar-siguiente`, {
    headers: { "x-box-token": "demo-sec-1" },
  });
  expect(callRes.ok()).toBeTruthy();

  await page.goto("/sala/");
  await page.getByRole("button", { name: /activar el sonido/i }).click();
  await expect(page.locator(".sala-numero")).toContainText(numero);
});
