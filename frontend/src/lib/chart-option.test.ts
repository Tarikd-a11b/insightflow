import { describe, expect, it } from "vitest";
import { axisFormatter } from "./chart-option";

describe("eksen biçimi", () => {
  it("birim eksendeki en büyük değere göre bir kez seçilir", () => {
    const f = axisFormatter([1638, 18000], false);
    expect([0, 3000, 9000, 12000, 18000].map(f)).toEqual(["0", "3 B", "9 B", "12 B", "18 B"]);
  });

  it("milyonlarda tüm etiketler Mn", () => {
    const f = axisFormatter([null, 1_200_000, 3_000_000], false);
    expect([500_000, 1_000_000, 1_500_000].map(f)).toEqual(["0,5 Mn", "1 Mn", "1,5 Mn"]);
  });

  it("küçük değerler Türkçe binlik ayırıcıyla, kısaltmasız", () => {
    const f = axisFormatter([6000, 9500], false);
    expect([3000, 6000, 9000].map(f)).toEqual(["3.000", "6.000", "9.000"]);
  });

  it("yüzde ve boş veri", () => {
    expect(axisFormatter([0.5], true)(0.25)).toBe("%25");
    expect(axisFormatter([], false)(12.5)).toBe("12,5");
  });
});
