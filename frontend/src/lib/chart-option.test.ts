import { describe, expect, it } from "vitest";
import { axisFormatter, buildOption, PRINT_THEME } from "./chart-option";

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

describe("tek serili çubuk grafik", () => {
  it("bütün çubuklar serinin tek rengini kullanır, kategori başına renk yok", () => {
    const spec = { kind: "bar", x: "kategori", yLabel: "ciro", categories: ["A", "B", "C"], series: [{ name: "ciro", data: [3, 2, 1] }], percent: false } as unknown as Parameters<typeof buildOption>[0];
    const option = buildOption(spec, PRINT_THEME) as { series: { data: { itemStyle: { color?: string } }[] }[] };
    expect(option.series[0].data.every((d) => d.itemStyle.color === undefined)).toBe(true);
  });
});
