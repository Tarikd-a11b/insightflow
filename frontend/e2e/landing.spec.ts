import { expect, test } from "@playwright/test";

test("tanıtım sayfası açılır, uygulamaya ve geri geçilir", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Verine Türkçe sor.");
  await expect(page.getByRole("heading", { name: "Ölçüm sonuçları" })).toBeAttached();
  await page.getByRole("main").getByRole("link", { name: "Uygulamayı aç" }).first().click();
  await expect(page).toHaveURL(/\/uygulama$/);
  await page.getByRole("link", { name: "Proje tanıtımı" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("tablo görünümü, örnek sorular ve bilmece tıklanınca cevap verir", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Yapay zekânın gördüğü" }).click();
  await expect(page.getByText("modele gider. Giden yalnızca sütun adları ve türleri.")).toBeVisible();
  await page.getByRole("tab", { name: "Senin gördüğün" }).click();
  await expect(page.getByText("tarayıcında açılır ve orada kalır.")).toBeVisible();

  await page.getByRole("button", { name: "En çok sipariş hangi şehirden geliyor?" }).click();
  await expect(page.getByText("İstanbul, 11.274")).toBeVisible();
  await expect(page.getByText("COUNT(*) AS siparis", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: /^Sorgu hatasız çalıştı.*31/ }).click();
  await expect(page.getByText(/Doğru\. Yanlış cevap hata vermez/)).toBeVisible();
  await expect(page.getByText("nps_puani <= 6", { exact: false })).toBeVisible();
});
