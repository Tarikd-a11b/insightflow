import { describeResult } from "./answer-text";
import type { ChartKind } from "./api";
import type { DataEngine } from "./data/engine";
import { PRIMARY_TABLE } from "./data/tables";
import type { DatasetProfile, QueryResult, TableProfile } from "./data/types";
import { pinStore, type Pin } from "./pins";

interface DashboardCard {
  question: string;
  explanation: string;
  sql: string;
  chart: ChartKind;
}

/**
 * Veri profiline göre en fazla 4 grafiklik bir pano kurar. Model kullanılmaz: sorgular kural tabanlıdır ve
 * her kartın cümlesi, cevap kartlarındaki gibi sonucun kendisinden hesaplanır (hazır metin yok).
 */
export async function generateAutoDashboard(
  engine: DataEngine,
  profile: DatasetProfile,
): Promise<Pin[]> {
  const table = (profile as Partial<TableProfile>).table ?? PRIMARY_TABLE;
  const cols = profile.columns;

  const numerics = cols.filter((c) => c.kind === "numeric" && !c.identifier);
  const temporals = cols.filter((c) => c.kind === "temporal");
  const categoricals = cols.filter((c) => (c.kind === "text" || c.kind === "other") && !c.identifier && c.distinct <= 50);

  // Ana ölçü: önce parasal/hacim adı taşıyan sütun (ilk sayısal sütun çoğu zaman "adet" gibi ikincil bir sayıdır).
  const primaryMetric = pickMetric(numerics);
  const primaryTime = temporals[0] ?? null;
  const primaryCat = categoricals[0] ?? null;
  const secondaryCat = categoricals[1] ?? categoricals[0] ?? null;

  const queries: DashboardCard[] = [];
  const q = (name: string) => `"${name.replaceAll('"', '""')}"`;
  const T = q(table);

  // 1. Genel özet: toplam, ortalama ve kayıt sayısı (en büyük tek değer bir yöneticiye pek bir şey söylemez).
  if (primaryMetric) {
    const m = primaryMetric.name;
    queries.push({
      question: "Genel özet",
      explanation: `${totalLabel(m, true)}, ortalama ${m} ve kayıt sayısı.`,
      sql: `SELECT ROUND(SUM(${q(m)}), 2) AS ${q(totalLabel(m, true))}, ROUND(AVG(${q(m)}), 2) AS ${q(`Ortalama ${m}`)}, COUNT(*) AS "Kayıt sayısı" FROM ${T}`,
      chart: "kpi",
    });
  } else {
    queries.push({
      question: "Genel özet",
      explanation: "Tablodaki kayıt sayısı.",
      sql: `SELECT COUNT(*) AS "Kayıt sayısı" FROM ${T}`,
      chart: "kpi",
    });
  }

  // 2. Aylık trend: günlük seri gürültülüdür, ay ölçeği eğilimi okunur kılar.
  if (primaryTime && primaryMetric) {
    const t = primaryTime.name;
    const m = primaryMetric.name;
    queries.push({
      question: `Aylara göre ${totalLabel(m)}`,
      explanation: `${t} sütununa göre her ayın ${totalLabel(m)} değeri.`,
      sql: `SELECT CAST(date_trunc('month', ${q(t)}) AS DATE) AS ay, ROUND(SUM(${q(m)}), 2) AS ${q(totalLabel(m, true))} FROM ${T} WHERE ${q(t)} IS NOT NULL GROUP BY 1 ORDER BY 1`,
      chart: "line",
    });
  }

  // 3–4. İki kategori kırılımı; ikisi de toplam üzerinden, böylece çubuklar arasında gerçek fark görünür.
  const breakdowns = [primaryCat, secondaryCat].filter((c, i, all): c is NonNullable<typeof c> => c !== null && all.findIndex((x) => x?.name === c.name) === i);
  for (const c of breakdowns) {
    const name = c.name;
    queries.push(
      primaryMetric
        ? {
            question: `${name} bazında ${totalLabel(primaryMetric.name)}`,
            explanation: `${name} değerlerine göre ${totalLabel(primaryMetric.name)}, en büyük 8 değer.`,
            sql: `SELECT ${q(name)}, ROUND(SUM(${q(primaryMetric.name)}), 2) AS ${q(totalLabel(primaryMetric.name, true))} FROM ${T} WHERE ${q(name)} IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
            chart: "bar",
          }
        : {
            question: `${name} bazında kayıt sayısı`,
            explanation: `${name} değerlerine göre kayıt sayısı, en büyük 8 değer.`,
            sql: `SELECT ${q(name)}, COUNT(*) AS "Kayıt sayısı" FROM ${T} WHERE ${q(name)} IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 8`,
            chart: "bar",
          },
    );
  }

  // Sorguları tarayıcıdaki motorda sırayla çalıştır ve panoya sabitle
  const createdPins: Pin[] = [];

  // Pano en yeni kartı en üstte gösterir; genel özetin başta kalması için ters sırayla sabitlenir.
  for (const card of [...queries].reverse()) {
    try {
      const start = performance.now();
      const res = await engine.query(card.sql);
      const ms = Math.round(performance.now() - start);
      const queryResult: QueryResult = { ...res, ms };

      const pin = await pinStore.add({
        datasetName: profile.name,
        question: card.question,
        explanation: card.explanation,
        sql: card.sql,
        chart: card.chart,
        result: queryResult,
        // KPI kutucukları değerleri zaten gösteriyor; aynı sayıları cümleyle tekrarlamaya gerek yok.
        answer: card.chart === "kpi" ? undefined : (describeResult(queryResult) ?? undefined),
      });

      createdPins.push(pin);
    } catch {
      // Bir sorgu çalışmazsa diğerlerini engelleme
    }
  }

  return createdPins;
}

const METRIC_PRIMARY = /tutar|ciro|gelir|satis|satış|hasilat|hasılat|revenue|amount|sales/i;
const METRIC_SECONDARY = /fiyat|ucret|ücret|maliyet|gider|kar|kâr|mrr|price|cost|profit/i;
const NOT_A_METRIC = /oran|rate|puan|score|yuzde|yüzde|gun|gün/i;

/** Panonun ana ölçüsünü seçer: parasal/hacim adı > diğer para adı > ilk sayısal sütun. */
export function pickMetric<T extends { name: string }>(numerics: T[]): T | null {
  const usable = numerics.filter((c) => !NOT_A_METRIC.test(c.name));
  return usable.find((c) => METRIC_PRIMARY.test(c.name)) ?? usable.find((c) => METRIC_SECONDARY.test(c.name)) ?? usable[0] ?? numerics[0] ?? null;
}

/** "toplam_tutar" gibi zaten toplam bildiren adlara ikinci kez "toplam" eklenmez. */
function totalLabel(metric: string, capital = false): string {
  if (/^toplam/i.test(metric)) return metric;
  return `${capital ? "Toplam" : "toplam"} ${metric}`;
}
