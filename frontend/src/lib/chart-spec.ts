import type { ChartKind } from "./api";
import type { QueryResult } from "./data/types";
import { locale, t } from "@/lib/i18n";

/**
 * Sonuç tablosundan grafik tanımı çıkarır. Modelin önerdiği tür (`hint`) bir ipucudur; sonucun şekli
 * o türe uymuyorsa şekle en uygun tür seçilir, hiçbiri uymuyorsa tablo gösterilir.
 */

export const MAX_SERIES = 4; // Paletin ilk 4 rengi doğrulandı; fazlası t("Diğer")e katlanır.
const MAX_BAR_ROWS = 30;
const OTHER = t("Diğer");

export type ColumnRole = "time" | "number" | "category";

export interface Series {
  name: string;
  /** line: [isoTarih, değer], bar: kategori sırasına göre değer, scatter: [x, y] */
  data: (number | null)[] | [string, number | null][] | [number, number][];
}

export type ChartSpec =
  /** categorical: x ekseni tarih değil, sonucun satır sırasındaki kategori etiketleri (sütun → çizgi geçişi). */
  | { kind: "line"; x: string; series: Series[]; percent: boolean; yLabel: string; categorical?: boolean }
  | { kind: "bar"; x: string; categories: string[]; series: Series[]; percent: boolean; yLabel: string }
  | { kind: "donut"; x: string; series: { name: string; value: number }[]; percent: boolean; yLabel: string }
  | { kind: "scatter"; x: string; y: string; series: Series[] }
  | { kind: "kpi"; items: { label: string; value: number | string; percent: boolean }[] }
  | { kind: "table" };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/;
const PERIOD_NAME = /^(saat|saati|hour|hr|ay|ayi|ayı|month|gun|gün|gunu|günü|day|dow|weekday|hafta|haftasi|haftası|week|yil|yıl|yili|yılı|year|ceyrek|çeyrek|quarter|qtr)(_?(no|num|number|of_day|of_week|of_year))?$|^(order|satis|satış|siparis|sipariş)_(saat|saati|hour|ay|month|gun|gün|day|yil|yıl|year)$/i;
const RATE_NAME = /(oran|orani|oranı|rate|ratio|yuzde|yüzde|pay|share|percent)/i;

export function columnRoles(result: QueryResult): Record<string, ColumnRole> {
  const roles: Record<string, ColumnRole> = {};
  for (const col of result.columns) {
    const values = result.rows.map((r) => r[col]).filter((v) => v !== null && v !== undefined);
    if (values.length > 0 && values.every((v) => typeof v === "number")) roles[col] = "number";
    else if (values.length > 0 && values.every((v) => typeof v === "string" && ISO_DATE.test(v))) roles[col] = "time";
    else roles[col] = "category";
  }
  // Dönem numarası (saat 7–21, ay 1–12, yıl 2025…) sayı olarak gelir ama ölçü değil, sıralı etikettir: sayı sayılırsa
  // "saatlere göre satış" dağılım grafiği ve anlamsız bir korelasyon cümlesi olur. Başka bir ölçü varsa kategoriye çevrilir.
  const numbers = result.columns.filter((c) => roles[c] === "number");
  if (numbers.length >= 2 && result.rows.length >= 2) {
    for (const col of numbers) {
      if (!PERIOD_NAME.test(col)) continue;
      const values = result.rows.map((r) => r[col]);
      if (values.every((v) => typeof v === "number" && Number.isInteger(v)) && new Set(values).size === values.length) {
        roles[col] = "category";
        break;
      }
    }
  }
  return roles;
}

/** 0-1 aralığında ve adı oran gibi olan sütunlar yüzde olarak gösterilir. */
export function isRate(result: QueryResult, col: string): boolean {
  if (!RATE_NAME.test(col)) return false;
  return result.rows.every((r) => r[col] === null || (typeof r[col] === "number" && (r[col] as number) >= 0 && (r[col] as number) <= 1));
}

export function humanize(col: string): string {
  const s = col.replace(/_/g, " ").trim();
  return s.charAt(0).toLocaleUpperCase(locale()) + s.slice(1);
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

function kpi(result: QueryResult, numbers: string[]): ChartSpec | null {
  if (result.rows.length !== 1 || numbers.length === 0 || numbers.length > 6) return null;
  const row = result.rows[0];
  return {
    kind: "kpi",
    items: result.columns.map((c) => ({
      label: humanize(c),
      value: typeof row[c] === "number" ? (row[c] as number) : String(row[c] ?? "—"),
      percent: numbers.includes(c) && isRate(result, c),
    })),
  };
}

function line(result: QueryResult, times: string[], numbers: string[], cats: string[]): ChartSpec | null {
  // Tarih yok, tek kategori: kategoriler satır sırasıyla x ekseninde (kullanıcı sütun grafiğinden çizgiye geçebilsin).
  if (times.length === 0 && cats.length === 1 && numbers.length >= 1 && result.rows.length >= 2 && result.rows.length <= MAX_BAR_ROWS) {
    const [x] = cats;
    const shown = numbers.slice(0, MAX_SERIES);
    const rates = shown.map((c) => isRate(result, c));
    const sameUnit = rates.every((r) => r === rates[0]) && sameMagnitude(result, shown);
    const plotted = sameUnit ? shown : shown.slice(0, 1);
    return {
      kind: "line",
      x,
      categorical: true,
      percent: isRate(result, plotted[0]),
      yLabel: plotted.length === 1 ? humanize(plotted[0]) : "",
      series: plotted.map((c) => ({ name: humanize(c), data: result.rows.map((r) => [String(r[x] ?? "—"), num(r[c])] as [string, number | null]) })),
    };
  }
  if (times.length !== 1 || numbers.length === 0 || result.rows.length < 2) return null;
  const x = times[0];

  // Uzun biçim (ay, kategori, değer): kategoriyi seriye çevir, en büyük 3 dışındakileri "Diğer"e topla.
  if (cats.length === 1 && numbers.length === 1) {
    const [cat] = cats;
    const [value] = numbers;
    const totals = new Map<string, number>();
    for (const r of result.rows) totals.set(String(r[cat]), (totals.get(String(r[cat])) ?? 0) + (num(r[value]) ?? 0));
    const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const keep = ranked.length > MAX_SERIES ? ranked.slice(0, MAX_SERIES - 1) : ranked;
    const rate = isRate(result, value);

    const buckets = new Map<string, Map<string, number>>();
    for (const r of result.rows) {
      const name = keep.includes(String(r[cat])) ? String(r[cat]) : OTHER;
      const bucket = buckets.get(name) ?? new Map<string, number>();
      const t = String(r[x]);
      // Oranlar toplanamaz; "Diğer" yalnızca toplanabilir değerlerde oluşturulur.
      if (name === OTHER && rate) continue;
      bucket.set(t, (bucket.get(t) ?? 0) + (num(r[value]) ?? 0));
      buckets.set(name, bucket);
    }
    const order = [...keep, ...(buckets.has(OTHER) ? [OTHER] : [])];
    return {
      kind: "line",
      x,
      percent: rate,
      yLabel: humanize(value),
      series: order.map((name) => ({
        name,
        data: [...(buckets.get(name) ?? new Map()).entries()].sort(([a], [b]) => a.localeCompare(b)),
      })),
    };
  }

  if (cats.length > 0) return null;
  const sorted = [...result.rows].sort((a, b) => String(a[x]).localeCompare(String(b[x])));
  const shown = numbers.slice(0, MAX_SERIES);
  return {
    kind: "line",
    x,
    percent: shown.every((c) => isRate(result, c)),
    yLabel: shown.length === 1 ? humanize(shown[0]) : "",
    series: shown.map((c) => ({ name: humanize(c), data: sorted.map((r) => [String(r[x]), num(r[c])] as [string, number | null]) })),
  };
}

function bar(result: QueryResult, times: string[], numbers: string[], cats: string[]): ChartSpec | null {
  const labelCols = [...cats, ...times];
  if (labelCols.length !== 1 || numbers.length === 0 || result.rows.length < 1 || result.rows.length > MAX_BAR_ROWS) return null;
  const [x] = labelCols;
  const shown = numbers.slice(0, MAX_SERIES);
  // Farklı birimdeki ölçüler tek eksende yanıltır (ör. adet ile tutar); bu durumda yalnızca ilk ölçü çizilir.
  const rates = shown.map((c) => isRate(result, c));
  const sameUnit = rates.every((r) => r === rates[0]) && sameMagnitude(result, shown);
  const plotted = sameUnit ? shown : shown.slice(0, 1);
  return {
    kind: "bar",
    x,
    categories: result.rows.map((r) => String(r[x] ?? "—")),
    percent: isRate(result, plotted[0]),
    yLabel: plotted.length === 1 ? humanize(plotted[0]) : "",
    series: plotted.map((c) => ({ name: humanize(c), data: result.rows.map((r) => num(r[c])) })),
  };
}

function donut(result: QueryResult, times: string[], numbers: string[], cats: string[]): ChartSpec | null {
  const labelCols = [...cats, ...times];
  if (labelCols.length !== 1 || numbers.length === 0 || result.rows.length < 2 || result.rows.length > 12) return null;
  const [x] = labelCols;
  const [valCol] = numbers;
  const values = result.rows.map((r) => num(r[valCol]));
  if (values.some((v) => v === null || v < 0)) return null;
  const total = values.reduce((acc: number, v) => acc + (v ?? 0), 0);
  if (!total || total <= 0) return null;

  return {
    kind: "donut",
    x,
    yLabel: humanize(valCol),
    percent: isRate(result, valCol),
    series: result.rows.map((r) => ({
      name: String(r[x] ?? "—"),
      value: num(r[valCol]) ?? 0,
    })),
  };
}

function sameMagnitude(result: QueryResult, cols: string[]): boolean {
  if (cols.length < 2) return true;
  const maxes = cols.map((c) => Math.max(...result.rows.map((r) => Math.abs(num(r[c]) ?? 0))));
  const lo = Math.min(...maxes);
  const hi = Math.max(...maxes);
  return lo > 0 && hi / lo <= 10;
}

function scatter(result: QueryResult, numbers: string[]): ChartSpec | null {
  if (numbers.length < 2 || result.rows.length < 3) return null;
  const [x, y] = numbers;
  const points = result.rows
    .map((r) => [num(r[x]), num(r[y])])
    .filter((p): p is [number, number] => p[0] !== null && p[1] !== null);
  return { kind: "scatter", x, y, series: [{ name: `${humanize(x)} – ${humanize(y)}`, data: points }] };
}

export interface ChartKindOption {
  kind: ChartKind;
  label: string;
  available: boolean;
  reason?: string;
}

/** Veri yapısına göre hangi grafik türlerinin geçerli olduğunu hesaplar ve geçersiz olanların nedenini döner. */
export function getAvailableChartKinds(result: QueryResult): ChartKindOption[] {
  if (result.rows.length === 0) {
    return [
      { kind: "bar", label: t("Sütun"), available: false, reason: t("Boş sonuç tablosu") },
      { kind: "line", label: t("Çizgi"), available: false, reason: t("Boş sonuç tablosu") },
      { kind: "donut", label: t("Halka"), available: false, reason: t("Boş sonuç tablosu") },
      { kind: "scatter", label: t("Dağılım"), available: false, reason: t("Boş sonuç tablosu") },
      { kind: "kpi", label: "KPI", available: false, reason: t("Boş sonuç tablosu") },
      { kind: "table", label: t("Tablo"), available: true },
    ];
  }

  const roles = columnRoles(result);
  const of = (role: ColumnRole) => result.columns.filter((c) => roles[c] === role);
  const numbers = of("number");
  const times = of("time");
  const cats = of("category");
  const labelCols = [...cats, ...times];
  const rowCount = result.rows.length;

  // Bar check
  const barOk = labelCols.length === 1 && numbers.length >= 1 && rowCount >= 1 && rowCount <= MAX_BAR_ROWS;
  const barReason = !barOk
    ? rowCount > MAX_BAR_ROWS
      ? t("Çok fazla kategori ({n} satır, maksimum {max})", { n: rowCount, max: MAX_BAR_ROWS })
      : numbers.length === 0
      ? t("Sayısal sütun bulunamadı")
      : labelCols.length === 0
      ? t("Kategori veya zaman sütunu gerekli")
      : t("Çoklu kategori boyutu bar grafiğine uygun değil")
    : undefined;

  // Line check
  const lineOk = ((times.length === 1 && numbers.length >= 1) || (times.length === 0 && cats.length === 1 && numbers.length >= 1)) && rowCount >= 2;
  const lineReason = !lineOk
    ? rowCount < 2
      ? t("Trend grafiği için en az 2 veri noktası gerekli")
      : times.length === 0 && cats.length !== 1
      ? t("Zaman sütunu (tarih) veya sıralı seri gerekli")
      : numbers.length === 0
      ? t("Sayısal değer sütunu gerekli")
      : t("Zaman serisi yapısına uymuyor")
    : undefined;

  // Donut check
  const hasNegative = numbers.length > 0 && result.rows.some((r) => {
    const v = num(r[numbers[0]]);
    return v !== null && v < 0;
  });
  const donutOk = labelCols.length === 1 && numbers.length >= 1 && rowCount >= 2 && rowCount <= 12 && !hasNegative;
  const donutReason = !donutOk
    ? rowCount < 2
      ? t("Paylaşım oranı için en az 2 kategori gerekli")
      : rowCount > 12
      ? t("Halka grafik için çok fazla dilim ({n} satır, maksimum 12)", { n: rowCount })
      : numbers.length === 0
      ? t("Sayısal pay sütunu gerekli")
      : hasNegative
      ? t("Negatif değerler pasta/halka grafikte gösterilemez")
      : t("Tek kategori ve pozitif sayısal sütun gerekli")
    : undefined;

  // Scatter check
  const scatterOk = numbers.length >= 2 && rowCount >= 3;
  const scatterReason = !scatterOk
    ? numbers.length < 2
      ? t("Korelasyon için en az 2 sayısal sütun gerekli")
      : t("Dağılım için en az 3 satır veri gerekli")
    : undefined;

  // KPI check
  const kpiOk = rowCount === 1 && numbers.length >= 1 && numbers.length <= 6;
  const kpiReason = !kpiOk
    ? rowCount !== 1
      ? t("KPI yalnızca tek satırlık özet sonuçlar içindir")
      : numbers.length === 0
      ? t("Sayısal metrik bulunamadı")
      : t("6'dan fazla metrik kartı desteklenmez")
    : undefined;

  const options: ChartKindOption[] = [
    { kind: "bar", label: t("Sütun"), available: barOk, reason: barReason },
    { kind: "line", label: t("Çizgi"), available: lineOk, reason: lineReason },
    { kind: "donut", label: t("Halka"), available: donutOk, reason: donutReason },
    { kind: "scatter", label: t("Dağılım"), available: scatterOk, reason: scatterReason },
    { kind: "kpi", label: "KPI", available: kpiOk, reason: kpiReason },
    { kind: "table", label: t("Tablo"), available: true },
  ];
  // Seçilebilir görünen her tür gerçekten çizilebilmeli; aksi halde seçim sessizce başka grafiğe düşer.
  const builders = chartBuilders(result);
  for (const o of options) {
    if (o.kind === "table" || !o.available) continue;
    const spec = builders[o.kind]();
    if (!spec || spec.kind !== o.kind) {
      o.available = false;
      o.reason = t("Bu sonucun yapısına uymuyor");
    }
  }
  return options;
}

function chartBuilders(result: QueryResult): Record<Exclude<ChartKind, "table">, () => ChartSpec | null> {
  const roles = columnRoles(result);
  const of = (role: ColumnRole) => result.columns.filter((c) => roles[c] === role);
  const numbers = of("number");
  const times = of("time");
  const cats = of("category");
  return {
    kpi: () => kpi(result, numbers),
    line: () => line(result, times, numbers, cats),
    bar: () => bar(result, times, numbers, cats),
    donut: () => donut(result, times, numbers, cats),
    scatter: () => scatter(result, numbers),
  };
}

export function buildChartSpec(hint: ChartKind, result: QueryResult): ChartSpec {
  if (result.rows.length === 0) return { kind: "table" };
  const builders = chartBuilders(result);

  if (hint !== "table") {
    const fromHint = builders[hint]?.();
    if (fromHint) return fromHint;
  }
  // İpucu uymadıysa şekle göre en uygun tür seçilir.
  for (const kind of ["kpi", "line", "bar", "donut", "scatter"] as const) {
    const spec = builders[kind]();
    // Kategorik çizgi yalnız açıkça istenince; kendiliğinden seçimde kategoriler sütun grafiğiyle gösterilir.
    if (spec && !(spec.kind === "line" && spec.categorical)) return spec;
  }
  return { kind: "table" };
}
