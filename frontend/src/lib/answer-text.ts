/**
 * Sonuçtan doğrudan cevap cümlesi: model açıklaması sorgunun ne yaptığını söyler, bu ise ne bulunduğunu.
 * Alan bilgisi olmayan kullanıcı tabloyu okumadan cevabı görsün diye. Model çağrısı yoktur; cümleler yalnızca
 * sonuç tablosundaki sayılardan kurulur, neden ya da tavsiye içermez.
 */

import { columnRoles, humanize, isRate } from "./chart-spec";
import type { QueryResult } from "./data/types";
import { describeCorrelation } from "./explore";
import { locale, t } from "./i18n";
import { fmtChange, fmtNum, periodLabel } from "./why";

const pct = new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 1 });
/** Toplamın payı ancak toplanabilir değerlerde anlamlı; ortalama/oran/medyan gibi adlarda pay verilmez. */
const NON_ADDITIVE = /(ort|avg|mean|ortalama|medyan|median|oran|rate|ratio|yuzde|yüzde|percent|min|max|en_)/i;

const toNum = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const label = (v: unknown) => (v === null || v === undefined || v === "" ? t("(boş)") : String(v));

function fmt(result: QueryResult, col: string, v: number): string {
  return isRate(result, col) ? pct.format(v) : fmtNum(v);
}

/** Tek satır: sayıların yanında satırın adı da söylenir ("Cheese toast — Toplam adet: 3.436"); yoksa cevap eksik kalır. */
function kpiAnswer(result: QueryResult, numbers: string[], labels: string[] = []): string | null {
  const row = result.rows[0];
  const keys = labels.map((c) => row[c]).filter((v) => v !== null && v !== undefined && v !== "").map(String).slice(0, 3);
  const parts = numbers
    .map((c) => ({ c, v: toNum(row[c]) }))
    .filter((p): p is { c: string; v: number } => p.v !== null)
    .slice(0, 4)
    .map((p) => `${humanize(p.c)}: ${fmt(result, p.c, p.v)}`);
  if (parts.length === 0) return null;
  return keys.length ? `${keys.join(", ")} — ${parts.join(" · ")}.` : `${parts.join(" · ")}.`;
}

function rankingAnswer(result: QueryResult, dim: string, value: string, partial = false): string | null {
  const rows = result.rows
    .map((r) => ({ key: label(r[dim]), v: toNum(r[value]) }))
    .filter((r): r is { key: string; v: number } => r.v !== null);
  if (rows.length < 2) return null;
  const sorted = [...rows].sort((a, b) => b.v - a.v);
  const top = sorted[0];
  const bottom = sorted[sorted.length - 1];
  const name = humanize(value).toLocaleLowerCase(locale());
  const total = rows.reduce((a, r) => a + r.v, 0);
  const shareable = !partial && !isRate(result, value) && !NON_ADDITIVE.test(value) && rows.every((r) => r.v >= 0) && total > 0;

  const share = shareable ? t(", toplamın {pct} kadarı", { pct: pct.format(top.v / total) }) : "";
  const sentences = [t("En yüksek {name}: {key} ({value}{share}).", { name, key: top.key, value: fmt(result, value, top.v), share })];
  sentences.push(t("En düşük: {key} ({value}).", { key: bottom.key, value: fmt(result, value, bottom.v) }));
  if (shareable && rows.length > 4) {
    const top3 = sorted.slice(0, 3).reduce((a, r) => a + r.v, 0);
    sentences.push(t("İlk 3 değer toplamın {pct} kadarını oluşturuyor.", { pct: pct.format(top3 / total) }));
  } else if (rows.length === 2 && bottom.v > 0 && top.v / bottom.v >= 1.1) {
    sentences.push(t("{a}, {b} değerinin {x} katı.", { a: top.key, b: bottom.key, x: fmtNum(Math.round((top.v / bottom.v) * 10) / 10) }));
  }
  return sentences.join(" ");
}

function trendAnswer(result: QueryResult, time: string, value: string): string | null {
  const points = result.rows
    .map((r) => ({ t: String(r[time]), v: toNum(r[value]) }))
    .filter((p): p is { t: string; v: number } => p.v !== null)
    .sort((a, b) => a.t.localeCompare(b.t));
  if (points.length < 2) return null;
  const periods = points.map((p) => p.t);
  const at = (p: string) => periodLabel(p, periods);
  const first = points[0];
  const last = points[points.length - 1];
  const peak = points.reduce((a, b) => (b.v > a.v ? b : a));
  const low = points.reduce((a, b) => (b.v < a.v ? b : a));
  const name = humanize(value);
  const change = isRate(result, value)
    ? `${pct.format(first.v)} → ${pct.format(last.v)}`
    : `${fmtNum(first.v)} → ${fmtNum(last.v)} (${fmtChange(first.v, last.v)})`;
  const sentences = [`${name}, ${at(first.t)} → ${at(last.t)}: ${change}.`];
  if (points.length >= 3) sentences.push(t("En yüksek dönem {peak} ({pv}), en düşük {low} ({lv}).", { peak: at(peak.t), pv: fmt(result, value, peak.v), low: at(low.t), lv: fmt(result, value, low.v) }));
  return sentences.join(" ");
}

/** Uzun biçim (dönem, kategori, değer): son dönemde öne çıkan kategori. */
function latestLeaderAnswer(result: QueryResult, time: string, dim: string, value: string): string | null {
  const periods = [...new Set(result.rows.map((r) => String(r[time])))].sort();
  const last = periods[periods.length - 1];
  const rows = result.rows.filter((r) => String(r[time]) === last);
  const ranking = rankingAnswer({ ...result, rows }, dim, value);
  return ranking ? t("{period} döneminde: {ranking}", { period: periodLabel(last, periods), ranking }) : null;
}

/** `partial`: sonuç satır sınırında kesildi; toplamın payı eksik toplamla hesaplanacağı için verilmez. */
export function describeResult(result: QueryResult, partial = false): string | null {
  if (result.rows.length === 0) return null;
  const roles = columnRoles(result);
  const of = (role: string) => result.columns.filter((c) => roles[c] === role);
  const numbers = of("number");
  const times = of("time");
  const cats = of("category");
  if (numbers.length === 0) return null;

  if (result.rows.length === 1) return kpiAnswer(result, numbers, [...cats, ...times]);
  if (times.length === 1 && cats.length === 0) return trendAnswer(result, times[0], numbers[0]);
  if (times.length === 1 && cats.length === 1) return latestLeaderAnswer(result, times[0], cats[0], numbers[0]);
  const labels = [...cats, ...times];
  if (labels.length === 1) return rankingAnswer(result, labels[0], numbers[0], partial);
  if (labels.length === 0 && numbers.length >= 2 && result.rows.length >= 3) {
    const xs = result.rows.map((r) => toNum(r[numbers[0]]));
    const ys = result.rows.map((r) => toNum(r[numbers[1]]));
    return describeCorrelation(pearson(xs, ys), humanize(numbers[0]), humanize(numbers[1]));
  }
  return null;
}

export function pearson(xs: (number | null)[], ys: (number | null)[]): number | null {
  const pairs = xs.map((x, i) => [x, ys[i]]).filter((p): p is [number, number] => p[0] !== null && p[1] !== null);
  if (pairs.length < 3) return null;
  const mx = pairs.reduce((a, p) => a + p[0], 0) / pairs.length;
  const my = pairs.reduce((a, p) => a + p[1], 0) / pairs.length;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (const [x, y] of pairs) {
    sxy += (x - mx) * (y - my);
    sxx += (x - mx) ** 2;
    syy += (y - my) ** 2;
  }
  return sxx === 0 || syy === 0 ? null : sxy / Math.sqrt(sxx * syy);
}

/**
 * Sonuç fiilen boş mu: hiç satır yok, ya da GROUP BY'sız toplama hiçbir satırı tutmadığı için tek satır ve tüm
 * değerleri NULL (SUM/AVG boş kümede NULL döner; tabloda yalnız "—" görünürdü).
 */
export function isEmptyResult(result: QueryResult): boolean {
  if (result.rows.length === 0) return true;
  return result.rows.length === 1 && Object.values(result.rows[0]).every((v) => v === null || v === undefined);
}

export interface Measure {
  /** Sonuç sütununun adı (takma ad); yoksa ifadenin kendisi. */
  name: string;
  description: string;
}

const AGGREGATES = /\b(count|sum|avg|mean|median|min|max)\s*\(/gi;

function unquote(id: string): string {
  return id.startsWith('"') ? id.slice(1, -1).replace(/""/g, '"') : id;
}

/**
 * Sorgunun neyi saydığı/topladığı, SQL'den kuralla okunur (model çağrısı yok). "Sipariş sayısı" adlı bir sütun
 * aslında satır sayıyor olabilir: COUNT(*) bir satış kalemini, COUNT(DISTINCT fis_no) bir siparişi sayar.
 * Takma adı olan toplamalar gösterilir (sonuçta görünen sütunlar); hiç yoksa ilk toplama.
 */
export function describeMeasures(sql: string): Measure[] {
  const found: (Measure & { aliased: boolean })[] = [];
  for (const m of sql.matchAll(AGGREGATES)) {
    const fn = m[1].toLowerCase();
    const open = (m.index ?? 0) + m[0].length;
    let depth = 1;
    let i = open;
    for (; i < sql.length && depth > 0; i++) {
      if (sql[i] === "(") depth++;
      else if (sql[i] === ")") depth--;
    }
    if (depth !== 0) continue;
    const inner = sql.slice(open, i - 1).trim();
    const rest = sql.slice(i);
    if (/^\s*(over|filter)\b/i.test(rest)) continue; // pencere/filtreli ifadelerde açıklama yanıltıcı olabilir
    const alias = /^\s*(?:as\s+)?("(?:[^"]|"")+"|[A-Za-z_À-ɏ][\wÀ-ɏ]*)/i.exec(rest);
    const aliasName = alias && !/^(from|where|group|order|having|limit|and|or|as|desc|asc|end|then|else|when)$/i.test(alias[1]) ? unquote(alias[1]) : null;
    const distinct = /^distinct\s+/i.test(inner);
    const arg = inner.replace(/^distinct\s+/i, "").replace(/"/g, "");
    let description: string;
    if (fn === "count") {
      description =
        arg === "*" || arg === "1"
          ? t("satır (kayıt) sayısı; her satır bir kayıttır, sipariş ya da müşteri olmayabilir")
          : distinct
            ? t("farklı {col} sayısı", { col: arg })
            : t("{col} dolu olan satır sayısı", { col: arg });
    } else {
      const word = { sum: t("toplamı"), avg: t("ortalaması"), mean: t("ortalaması"), median: t("medyanı"), min: t("en küçüğü"), max: t("en büyüğü") }[fn] ?? fn;
      description = `${arg} ${word}`;
    }
    found.push({ name: aliasName ? humanize(aliasName) : `${fn.toUpperCase()}(${inner})`, description, aliased: aliasName !== null });
  }
  const aliased = found.filter((f) => f.aliased);
  // Takma adsız tek toplama gösterilir; birden çoksa (ör. SUM(kâr) / SUM(ciro) * 100) ilki sonucun ne olduğunu anlatmaz.
  const list = aliased.length ? aliased : found.length === 1 ? found : [];
  const seen = new Set<string>();
  return list.filter((f) => !seen.has(f.name) && seen.add(f.name)).slice(0, 4).map(({ name, description }) => ({ name, description }));
}
