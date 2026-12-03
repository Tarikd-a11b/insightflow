import { expect, test } from "@playwright/test";
import { mockApi } from "./mock-api";

/**
 * İlk ziyarette motor dosyası (~36 MB açılmış) iner. Yavaş bağlantıda (ör. sunum salonu Wi-Fi'ı) kullanıcı yalnızca
 * dönen bir simge değil, gerçek ilerlemeyi görmeli.
 */
test("yavaş bağlantıda motor indirme ilerlemesi gösterilir ve artar", async ({ page, context }) => {
  await mockApi(page);
  await page.goto("/");
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 50, downloadThroughput: 2_000_000, uploadThroughput: 500_000 });

  await page.getByRole("button", { name: /E-ticaret satışları/ }).click();
  const bar = page.getByRole("progressbar", { name: "Analiz motoru indirme ilerlemesi" });
  await expect(bar).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("status")).toContainText("Analiz motoru indiriliyor");
  const first = Number(await bar.getAttribute("aria-valuenow"));
  await expect.poll(async () => Number(await bar.getAttribute("aria-valuenow")), { timeout: 30_000 }).toBeGreaterThan(first);

  // İndirme bitince normal akış sürer.
  await page.getByRole("button", { name: "Veri Tablosu", exact: true }).waitFor({ timeout: 120_000 });
});
