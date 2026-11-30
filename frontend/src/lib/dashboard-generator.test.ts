import { describe, expect, it } from "vitest";
import { pickMetric } from "./dashboard-generator";

const cols = (...names: string[]) => names.map((name) => ({ name }));

describe("otomatik pano ana ölçüsü", () => {
  it.each([
    [["adet", "birim_fiyat", "indirim_orani", "toplam_tutar"], "toplam_tutar"],
    [["koltuk_sayisi", "aylik_gelir_usd", "destek_talebi", "son_giristen_gun", "nps_puani"], "aylik_gelir_usd"],
    [["adet", "birim_fiyat"], "birim_fiyat"],
    [["indirim_orani", "adet"], "adet"],
    [["skor"], "skor"],
  ])("%j → %s", (names, expected) => {
    expect(pickMetric(cols(...names))?.name).toBe(expected);
  });

  it("sayısal sütun yoksa null", () => {
    expect(pickMetric([])).toBeNull();
  });
});
