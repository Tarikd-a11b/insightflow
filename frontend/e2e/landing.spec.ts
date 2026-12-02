import { expect, test } from "@playwright/test";

test("tanıtım sayfası açılır, uygulamaya ve geri geçilir", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "InsightFlow" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Uygulamayı aç" }).first().click();
  await expect(page).toHaveURL(/\/uygulama$/);
  await page.getByRole("link", { name: "Proje tanıtımı" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("kaydırdıkça hikâye adım adım ilerler", async ({ page }) => {
  await page.goto("/");
  const current = page.locator('#nasil [aria-current="step"]');
  await page.locator("#nasil").scrollIntoViewIfNeeded();
  await expect(current).toContainText("Dağınık veriler");
  await page.getByRole("button", { name: /Türkçe sor/ }).click();
  await expect(current).toContainText("Türkçe sor");
  await expect(page.getByText("Hangi kategori en çok ciro yaptı?")).toBeVisible();
  await page.getByRole("button", { name: /Grafik hazır/ }).click();
  await expect(current).toContainText("Grafik hazır");
  await expect(page.getByText("Elektronik, 293.400 ₺")).toBeVisible();
});
