import { expect, test } from "@playwright/test";
import { mockApi, openDemo } from "./mock-api";

test("otomatik pano: model çağrısı yok, cümleler sonuçtan hesaplanır, hazır metin yok", async ({ page }) => {
  const api = await mockApi(page);
  await openDemo(page);
  await page.getByRole("button", { name: /Otomatik pano/ }).first().click();
  const board = page.getByRole("button", { name: "Pano", exact: true });
  await expect(board).toContainText("4");

  const titles = page.locator("h3");
  await expect(titles.first()).toHaveText("Genel özet");
  await expect(page.getByText("Aylara göre toplam_tutar", { exact: true })).toBeVisible();
  await expect(page.getByText("kategori bazında toplam_tutar", { exact: true })).toBeVisible();
  await expect(page.getByText(/En yüksek toplam tutar: Elektronik \(29,3\sMn/)).toBeVisible();
  await expect(page.getByText(/Yönetici içgörüsü/i)).toHaveCount(0);
  for (const path of ["/sql", "/summary"]) expect(api.bodies(path)).toHaveLength(0);

  // Yeniden kurulunca eski otomatik kartların yerine geçer; pano üst üste birikmez.
  await page.getByRole("button", { name: "Otomatik pano hazırla" }).last().click();
  await expect(page.locator("main h3")).toHaveCount(4);
  await expect(board).toContainText("4");
});
