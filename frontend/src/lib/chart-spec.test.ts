import { describe, expect, it } from "vitest";
import { buildChartSpec, columnRoles, getAvailableChartKinds, isRate, MAX_SERIES } from "./chart-spec";
import type { QueryResult } from "./data/types";

const result = (columns: string[], rows: unknown[][]): QueryResult => ({
  columns,
  rows: rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]]))),
  ms: 1,
});

describe("buildChartSpec", () => {
  it("zaman serisini çizgiye çevirir ve tarihe göre sıralar", () => {
    const spec = buildChartSpec("line", result(["ay", "ciro"], [["2024-02-01", 20], ["2024-01-01", 10]]));
    expect(spec.kind).toBe("line");
    if (spec.kind !== "line") return;
    expect(spec.series).toHaveLength(1);
    expect(spec.series[0].data[0]).toEqual(["2024-01-01", 10]);
  });

  it("kategori sonucunda Çizgi seçilince gerçekten çizgi verir (sütun grafiğine düşmez)", () => {
    const r = result(["sehir", "ciro", "adet"], [["İzmir", 30, 3], ["Ankara", 20, 2], ["Bursa", 10, 1]]);
    expect(getAvailableChartKinds(r).find((o) => o.kind === "line")?.available).toBe(true);
    const spec = buildChartSpec("line", r);
    expect(spec.kind).toBe("line");
    if (spec.kind !== "line") return;
    expect(spec.categorical).toBe(true);
    // Satır sırası korunur (kategoriler alfabetik sıralanmaz).
    expect(spec.series[0].data.map((d) => (d as [string, number])[0])).toEqual(["İzmir", "Ankara", "Bursa"]);
    // Kendiliğinden seçimde kategoriler sütun grafiğinde kalır.
    expect(buildChartSpec("donut", result(["k", "v"], [["a", -1], ["b", 2]])).kind).toBe("bar");
  });

  it("seçilebilir görünen her tür, istenince aynı türü üretir", () => {
    const shapes = [
      result(["ay", "ciro"], [["2024-01-01", 1], ["2024-02-01", 2]]),
      result(["k", "v"], [["a", 1], ["b", 2], ["c", 3]]),
      result(["ay", "k", "v", "w"], [["2024-01-01", "a", 1, 2], ["2024-02-01", "b", 2, 3]]),
      result(["x", "y"], [[1, 2], [2, 3], [3, 5]]),
      result(["v"], [[5]]),
    ];
    for (const r of shapes) {
      for (const o of getAvailableChartKinds(r)) {
        if (o.available && o.kind !== "table") expect(buildChartSpec(o.kind, r).kind).toBe(o.kind);
      }
    }
  });

  it("uzun biçimli zaman serisini kategoriye göre serilere ayırır ve fazlasını Diğer'e katlar", () => {
    const rows: unknown[][] = [];
    ["A", "B", "C", "D", "E", "F"].forEach((k, i) => {
      rows.push(["2024-01-01", k, 100 - i * 10], ["2024-02-01", k, 110 - i * 10]);
    });
    const spec = buildChartSpec("line", result(["ay", "kategori", "ciro"], rows));
    expect(spec.kind).toBe("line");
    if (spec.kind !== "line") return;
    expect(spec.series.map((s) => s.name)).toEqual(["A", "B", "C", "Diğer"]);
    expect(spec.series.length).toBeLessThanOrEqual(MAX_SERIES);
    // Diğer = D+E+F
    expect(spec.series[3].data[0]).toEqual(["2024-01-01", 70 + 60 + 50]);
  });

  it("kategori + ölçüyü bara çevirir", () => {
    const spec = buildChartSpec("bar", result(["sehir", "ciro"], [["İstanbul", 5], ["Ankara", 3]]));
    expect(spec).toMatchObject({ kind: "bar", categories: ["İstanbul", "Ankara"] });
  });

  it("farklı büyüklükteki ölçüleri tek eksende çizmez", () => {
    const spec = buildChartSpec("bar", result(["plan", "musteri_sayisi", "gelir"], [["Pro", 2000, 900000], ["Starter", 3400, 160000]]));
    expect(spec.kind === "bar" && spec.series.map((s) => s.name)).toEqual(["Musteri sayisi"]);
  });

  it("tek satırı KPI olarak gösterir, oranı yüzde işaretler", () => {
    const spec = buildChartSpec("table", result(["musteri_sayisi", "churn_orani"], [[231, 0.18]]));
    expect(spec).toEqual({
      kind: "kpi",
      items: [
        { label: "Musteri sayisi", value: 231, percent: false },
        { label: "Churn orani", value: 0.18, percent: true },
      ],
    });
  });

  it("uymayan ipucunda şekle göre seçer", () => {
    const spec = buildChartSpec("scatter", result(["kanal", "adet"], [["Web", 3], ["Mobil", 5]]));
    expect(spec.kind).toBe("bar");
  });

  it("iki sayısal sütunu dağılıma çevirir", () => {
    const spec = buildChartSpec("scatter", result(["indirim", "adet"], [[0.1, 1], [0.2, 2], [0, 1]]));
    expect(spec.kind === "scatter" && spec.series[0].data).toHaveLength(3);
  });

  it("grafiğe uygun olmayan sonucu tabloda bırakır", () => {
    expect(buildChartSpec("bar", result(["ad", "sehir"], [["a", "b"], ["c", "d"]])).kind).toBe("table");
    expect(buildChartSpec("bar", result(["x"], [])).kind).toBe("table");
  });

  it("uygun kategori ve pozitif değerleri donut/halka grafiğe çevirir", () => {
    const spec = buildChartSpec("donut", result(["kategori", "tutar"], [["Elektronik", 1500], ["Giyim", 800], ["Gıda", 600]]));
    expect(spec.kind).toBe("donut");
    if (spec.kind === "donut") {
      expect(spec.series).toHaveLength(3);
      expect(spec.series[0]).toEqual({ name: "Elektronik", value: 1500 });
    }
  });

  it("negatif değer içeren veriyi donut grafiğe çevirmez", () => {
    const spec = buildChartSpec("donut", result(["kategori", "kar"], [["A", 100], ["B", -50]]));
    expect(spec.kind).not.toBe("donut");
  });

  it("getAvailableChartKinds doğru kısıt ve nedenleri döner", () => {
    const timeData = result(["ay", "ciro"], [["2024-01-01", 100], ["2024-02-01", 150]]);
    const options = getAvailableChartKinds(timeData);
    const lineOpt = options.find((o) => o.kind === "line");
    const scatterOpt = options.find((o) => o.kind === "scatter");
    expect(lineOpt?.available).toBe(true);
    expect(scatterOpt?.available).toBe(false);
    expect(scatterOpt?.reason).toContain("en az 2 sayısal");
  });
});

describe("isRate", () => {
  it("adı oran olmayan 0-1 değerleri yüzde saymaz", () => {
    const r = result(["indirim", "iade_orani"], [[0.1, 0.14]]);
    expect(isRate(r, "indirim")).toBe(false);
    expect(isRate(r, "iade_orani")).toBe(true);
  });
});

describe("dönem numarası sütunu", () => {
  const hourly = {
    columns: ["saat", "satis_adedi"],
    rows: [7, 8, 9, 13, 21].map((h, i) => ({ saat: h, satis_adedi: [8, 19, 21, 25, 1][i] * 1000 })),
    ms: 0,
  };

  it("saat numarası sayı değil etiket sayılır: dağılım yerine sütun grafik, sıra korunur", () => {
    expect(columnRoles(hourly)).toEqual({ saat: "category", satis_adedi: "number" });
    const spec = buildChartSpec("scatter", hourly);
    expect(spec.kind).toBe("bar");
    if (spec.kind === "bar") expect(spec.categories).toEqual(["7", "8", "9", "13", "21"]);
  });

  it("tek sayı sütunu ya da adı dönem olmayan sütun değişmez", () => {
    expect(columnRoles({ columns: ["saat"], rows: [{ saat: 7 }, { saat: 8 }], ms: 0 }).saat).toBe("number");
    expect(columnRoles({ columns: ["fiyat", "adet"], rows: [{ fiyat: 1, adet: 2 }, { fiyat: 2, adet: 3 }], ms: 0 }).fiyat).toBe("number");
  });
});
