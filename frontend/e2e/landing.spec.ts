import { expect, test } from "@playwright/test";

test("tanıtım sayfası açılır, uygulamaya ve geri geçilir", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Verine Türkçe sor.");
  await expect(page.getByRole("heading", { name: "İddia değil, ölçüm" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Uygulamayı aç" }).first().click();
  await expect(page).toHaveURL(/\/uygulama$/);
  await page.getByRole("link", { name: "Proje tanıtımı" }).click();
  await expect(page).toHaveURL(/\/$/);
});
