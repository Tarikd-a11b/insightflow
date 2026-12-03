import { expect, test } from "@playwright/test";
import { mockApi, openDemo, sqlOk } from "./mock-api";

test("telefon genişliğinde sayfa yatay kaymaz; panel tam ekran açılır", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await openDemo(page, "Gelir & gider");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Menü açılınca dört sayfanın hepsi ekranda tam görünür (kesilmez).
  await page.getByRole("button", { name: "Menüyü aç/kapat" }).click();
  const width = page.viewportSize()?.width ?? 0;
  for (const name of ["Soru & Analiz", "Pano", "Veri Tablosu", "Sütunlar & Veri Sağlığı"]) {
    const b = await page.getByRole("button", { name, exact: true }).boundingBox();
    expect(b && b.x >= 0 && b.x + b.width <= width).toBe(true);
  }
  await page.keyboard.press("Escape");

  await page.locator("[data-ledger]").click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual((page.viewportSize()?.width ?? 0) - 1);
});

test("telefonda soru kutusu ekranda; menü düğmeyle açılır, sayfa seçilince kapanır; öneriden gelen cevap görünür", async ({ page }) => {
  const api = await mockApi(page);
  api.queue("/sql", sqlOk("SELECT departman, SUM(tutar_try) AS toplam FROM data GROUP BY 1 ORDER BY 2 DESC", "bar"));
  await page.goto("/");
  await openDemo(page, "Gelir & gider");
  const height = page.viewportSize()?.height ?? 0;

  // Ana alan ekranın büyük kısmını alır; soru kutusu görünür (eskiden kenar çubuğu ekranı doldurup ana alanı dışarı itiyordu).
  const main = await page.locator("main").boundingBox();
  expect(main && main.y < height && main.height > height / 2).toBe(true);
  await expect(page.locator("#question")).toBeInViewport();
  const side = page.getByRole("complementary", { name: "Gezinme" });
  await expect(side).toBeHidden();

  await page.getByRole("button", { name: "Menüyü aç/kapat" }).click();
  await expect(side).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(side).toBeHidden();

  await page.getByRole("button", { name: "Menüyü aç/kapat" }).click();
  await side.getByRole("button", { name: "Veri Tablosu", exact: true }).click();
  await expect(side).toBeHidden();
  await expect(page.locator("table tbody tr").first()).toBeVisible();
  await page.getByRole("button", { name: "Menüyü aç/kapat" }).click();
  await side.getByRole("button", { name: "Soru & Analiz", exact: true }).click();

  await page.getByRole("region", { name: "Önerilen Sorular" }).getByRole("button").first().click();
  const card = page.locator("article").first();
  await expect(card.locator("[data-chart] svg")).toBeInViewport({ timeout: 30_000 });
});
