import { expect, test } from "@playwright/test";
import { ask, mockApi, sqlOk } from "./mock-api";

// Diğer senaryolar Türkçe kayıtlı tercihle koşar (playwright.config.ts); burada tercih yok: varsayılan dil görünür.
test.use({ storageState: { cookies: [], origins: [] } });

test("varsayılan dil İngilizce; demo veri İngilizce açılır, cevap, sayı biçimi ve modele giden dil buna uyar", async ({ page }) => {
  const api = await mockApi(page);
  api.queue("/sql", sqlOk("SELECT city, SUM(total_amount) AS revenue FROM data GROUP BY 1 ORDER BY 2 DESC LIMIT 20", "bar", "Revenue by city."));
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByText("Talk to your data.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch to English" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: /E-commerce sales/ }).click();
  await page.getByRole("button", { name: "Data Table", exact: true }).waitFor({ timeout: 45_000 });

  // İngilizce arayüzde demo dosyası da İngilizce: sütun adları ve değerler çevrilmiş, sayılar Türkçe sürümle aynı.
  await page.getByRole("button", { name: "Columns & Data Health", exact: true }).click();
  await expect(page.locator("section[aria-labelledby=schema-heading]")).toContainText("total_amount");
  await page.getByRole("button", { name: "Ask & Analyze", exact: true }).click();

  const card = await ask(page, "Revenue by city?");
  await expect(card.locator("[data-answer]")).toContainText("Highest revenue: New York (21.5M, 43.1% of the total).");
  await expect(card).toContainText("How it was calculated: Revenue by city.");
  await expect(card).toContainText("8 rows");

  const [body] = api.bodies("/sql");
  expect(body.language).toBe("en");
  expect(api.headers("/sql")[0]["accept-language"]).toBe("en");
});

test("TR'ye geçince sayfa Türkçe yenilenir ve tercih kalıcıdır", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByText("Talk to your data.")).toBeVisible();

  await page.getByRole("button", { name: "Switch to Turkish" }).click();
  await expect(page.getByText("Verinle doğrudan konuş.")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "tr");

  await page.reload();
  await expect(page.getByText("Verinle doğrudan konuş.")).toBeVisible();

  await page.getByRole("button", { name: "İngilizce'ye geç" }).click();
  await expect(page.getByText("Talk to your data.")).toBeVisible();
});
