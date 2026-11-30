import { expect, test } from "@playwright/test";
import { mockApi, openDemo, sqlOk } from "./mock-api";

test("telefon genişliğinde sayfa yatay kaymaz; panel tam ekran açılır", async ({ page }) => {
  await mockApi(page);
  await page.goto("/uygulama");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await openDemo(page, "Gelir & gider");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Dört sekmenin hepsi ekranda tam görünür (kesilmez).
  const tabs = page.getByRole("tablist", { name: "Görünüm" }).getByRole("tab");
  await expect(tabs).toHaveCount(4);
  const width = page.viewportSize()?.width ?? 0;
  for (const tab of await tabs.all()) {
    const b = await tab.boundingBox();
    expect(b && b.x >= 0 && b.x + b.width <= width).toBe(true);
  }

  await page.locator("[data-ledger]").click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual((page.viewportSize()?.width ?? 0) - 1);
});

test("telefonda cevaplar ve soru kutusu ekranda; veri paneli düğmeyle açılır, öneri sorulunca kapanır", async ({ page }) => {
  const api = await mockApi(page);
  api.queue("/sql", sqlOk("SELECT departman, SUM(tutar_try) AS toplam FROM data GROUP BY 1 ORDER BY 2 DESC", "bar"));
  await page.goto("/uygulama");
  await openDemo(page, "Gelir & gider");
  const height = page.viewportSize()?.height ?? 0;

  // Ana alan ekranın büyük kısmını alır; soru kutusu görünür (eskiden kenar çubuğu ekranı doldurup ana alanı dışarı itiyordu).
  const main = await page.locator("main").boundingBox();
  expect(main && main.y < height && main.height > height / 2).toBe(true);
  await expect(page.locator("#question")).toBeInViewport();
  await expect(page.getByRole("complementary", { name: "Veri ve öneriler" })).toBeHidden();

  await page.getByRole("button", { name: "Veri ve öneriler panelini aç" }).click();
  const side = page.getByRole("complementary", { name: "Veri ve öneriler" });
  await expect(side).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(side).toBeHidden();

  await page.getByRole("button", { name: "Veri ve öneriler panelini aç" }).click();
  await side.getByRole("region", { name: /Önerilen Sorular/i }).getByRole("button").first().click();
  await expect(side).toBeHidden();
  const card = page.locator("article").last();
  await expect(card.locator("[data-chart] svg")).toBeInViewport({ timeout: 30_000 });
});
