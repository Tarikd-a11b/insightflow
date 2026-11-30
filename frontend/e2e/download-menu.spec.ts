import { expect, test } from "@playwright/test";
import { ask, mockApi, openDemo, sqlOk } from "./mock-api";

test("İndir menüsü: biçimler tek menüde, CSV iner, Esc kapatır, tablo görünümünde PNG yok", async ({ page }) => {
  const api = await mockApi(page);
  api.queue("/sql", sqlOk("SELECT kategori, SUM(toplam_tutar) AS ciro FROM data GROUP BY 1 ORDER BY 2 DESC", "bar"));
  await openDemo(page);
  const card = await ask(page, "Kategori cirosu?");

  const trigger = card.getByRole("button", { name: "İndir" });
  await trigger.click();
  const menu = card.getByRole("menu", { name: "İndirme biçimi" });
  await expect(menu.getByRole("menuitem")).toHaveText([/PDF rapor/, /CSV tablo/, /PNG grafik/]);
  await expect(menu.getByRole("menuitem").first()).toBeFocused();

  const [download] = await Promise.all([page.waitForEvent("download"), menu.getByRole("menuitem", { name: /CSV tablo/ }).click()]);
  expect(download.suggestedFilename()).toMatch(/^insightflow-.*\.csv$/);
  await expect(menu).toHaveCount(0);

  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(card.getByRole("menu")).toHaveCount(0);
  await expect(trigger).toBeFocused();

  await card.getByRole("tab", { name: /Tablo/ }).click();
  await trigger.click();
  await expect(card.getByRole("menuitem")).toHaveText([/PDF rapor/, /CSV tablo/]);
});
