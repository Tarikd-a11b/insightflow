/**
 * Veri Sağlığı: yüklenen tablodaki yaygın kalite sorunlarını bulur ve isteğe bağlı olarak "temiz görünüm" kurar.
 * Tamamen tarayıcıda, model çağrısı olmadan çalışır. Tarama her zaman ORİJİNAL veri üzerinde yapılır; düzeltmeler
 * orijinali değiştirmez, ondan türetilen yeni bir tablo üretir (bkz. DataEngine.applyCleaning) ve geri alınabilir.
 *
 * Düzeltilebilen sorunlar: tekrar eden satırlar, "N/A" gibi boş yerine geçen yazılar, aynı değerin farklı yazımları
 * ("İzmir" / "izmir "), metin olarak saklanmış sayı/tarih. Yalnızca bilgi verilenler: eksik değerler (doldurmak veri
 * uydurmak olur) ve aykırı değerler (gerçek olabilir; silmek kullanıcının kararıdır).
 */

import { quoteIdent } from "./profile";
import type { ColumnProfile, QueryResult, TableProfile } from "./types";

export interface HealthRunner {
  query(sql: string): Promise<QueryResult>;
}

/** Boş hücre yerine yazılmış, anlamı "değer yok" olan metinler (küçük harfe çevrilip kırpılmış hâlleriyle). */
export const PLACEHOLDERS = ["", "na", "n/a", "#n/a", "null", "none", "nan", "-", "--", "?"];

/** Kimlik/kod sütunları (müşteri_id, posta kodu…) sayıya çevrilmez, yazımı birleştirilmez. */
const ID_NAME = /(^id$|_id$|^id_|uuid|guid|kod|code|telefon|phone|tckn|iban)/i;

const MAX_SPELLING_DISTINCT = 20_000;
const MAX_SPELLING_GROUPS = 200;
const TYPE_MIN_SHARE = 0.9;
const TYPE_MIN_VALUES = 5;
const OUTLIER_IQR = 3;

export interface ValueCount {
  value: string;
  count: number;
}

export interface SpellingGroup {
  /** Gruptaki tüm yazımların dönüştürüleceği hâl. */
  canonical: string;
  variants: ValueCount[];
}

export type Issue =
  | { kind: "duplicates"; id: string; count: number }
  | { kind: "placeholder"; id: string; column: string; count: number; examples: ValueCount[] }
  | { kind: "spelling"; id: string; column: string; groups: SpellingGroup[]; affected: number }
  | {
      kind: "type";
      id: string;
      column: string;
      target: "number" | "date";
      /** Sayılarda: "tr" = 1.234,5 biçimi (nokta binlik, virgül ondalık); "en" = 1234.5. */
      style: "tr" | "en";
      converted: number;
      failed: number;
      failedExamples: string[];
    }
  | { kind: "missing"; id: string; column: string; count: number; share: number }
  | { kind: "outlier"; id: string; column: string; count: number; low: number; high: number; examples: number[] };

export type FixableIssue = Extract<Issue, { kind: "duplicates" | "placeholder" | "spelling" | "type" }>;

export const isFixable = (issue: Issue): issue is FixableIssue =>
  issue.kind === "duplicates" || issue.kind === "placeholder" || issue.kind === "spelling" || issue.kind === "type";

export interface HealthReport {
  table: string;
  rowCount: number;
  issues: Issue[];
  ms: number;
}

const sqlString = (text: string) => `'${text.replace(/'/g, "''")}'`;
const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
const placeholderList = PLACEHOLDERS.map(sqlString).join(", ");

/** Değer "boş yerine geçen" bir yazı mı? */
export const isPlaceholderSql = (expr: string) => `lower(trim(${expr})) IN (${placeholderList})`;

/** Yazım karşılaştırma anahtarı: büyük/küçük harf, baş/son boşluk, çoklu boşluk ve Türkçe ı/i farkı yok sayılır. */
export const spellingKeySql = (expr: string) =>
  `replace(regexp_replace(lower(trim(${expr})), '\\s+', ' ', 'g'), 'ı', 'i')`;

/** Metni sayıya çevirir; çevrilemeyen NULL olur. "tr" biçimde 1.234,5 → 1234.5, 12,5 → 12.5. */
export function numberSql(expr: string, style: "tr" | "en"): string {
  const s = `trim(${expr})`;
  if (style === "en") return `TRY_CAST(${s} AS DOUBLE)`;
  return `TRY_CAST(CASE WHEN regexp_matches(${s}, '^-?\\d{1,3}(\\.\\d{3})+(,\\d+)?$') THEN replace(replace(${s}, '.', ''), ',', '.') ELSE replace(${s}, ',', '.') END AS DOUBLE)`;
}

/** Metni tarihe çevirir: ISO (2025-03-05), gün.ay.yıl ve gün/ay/yıl; çevrilemeyen NULL olur. */
export function dateSql(expr: string): string {
  const s = `trim(${expr})`;
  return `COALESCE(TRY_CAST(${s} AS DATE), try_strptime(${s}, '%d.%m.%Y')::DATE, try_strptime(${s}, '%d/%m/%Y')::DATE)`;
}

/** Yazım varyantlarından hedef yazımı seçer: boşluk sorunu olmayanlar arasında en sık olanı. */
export function pickCanonical(variants: ValueCount[]): string {
  const tidy = (v: string) => v.trim().replace(/\s+/g, " ");
  const clean = variants.filter((v) => v.value === tidy(v.value));
  const pool = clean.length > 0 ? clean : variants;
  const best = pool.reduce((a, b) => (b.count > a.count ? b : a));
  return tidy(best.value);
}

/** (anahtar, değer, adet) satırlarını yazım gruplarına çevirir; tek yazımlı anahtarlar sorun değildir. */
export function groupSpelling(rows: { key: string; value: string; count: number }[]): SpellingGroup[] {
  const byKey = new Map<string, ValueCount[]>();
  for (const r of rows) {
    const list = byKey.get(r.key) ?? [];
    list.push({ value: r.value, count: r.count });
    byKey.set(r.key, list);
  }
  const groups: SpellingGroup[] = [];
  for (const variants of byKey.values()) {
    if (variants.length < 2) continue;
    variants.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "tr"));
    groups.push({ canonical: pickCanonical(variants), variants });
  }
  const total = (g: SpellingGroup) => g.variants.reduce((n, v) => n + v.count, 0);
  return groups.sort((a, b) => total(b) - total(a));
}

/** Gruptaki hedef yazımdan farklı olan (dönüştürülecek) satır sayısı. */
export const spellingAffected = (groups: SpellingGroup[]) =>
  groups.reduce((n, g) => n + g.variants.filter((v) => v.value !== g.canonical).reduce((m, v) => m + v.count, 0), 0);

interface TextStats {
  nonNull: number;
  placeholders: number;
  numTr: number;
  numEn: number;
  dates: number;
  commas: number;
  leadingZero: number;
}

function textStatsSql(table: string, column: string): string {
  const c = quoteIdent(column);
  const valid = `${c} IS NOT NULL AND NOT (${isPlaceholderSql(c)})`;
  return `SELECT count(${c})::DOUBLE AS non_null,
  count(*) FILTER (WHERE ${isPlaceholderSql(c)})::DOUBLE AS placeholders,
  count(*) FILTER (WHERE ${valid} AND ${numberSql(c, "tr")} IS NOT NULL)::DOUBLE AS num_tr,
  count(*) FILTER (WHERE ${valid} AND ${numberSql(c, "en")} IS NOT NULL)::DOUBLE AS num_en,
  count(*) FILTER (WHERE ${valid} AND ${dateSql(c)} IS NOT NULL)::DOUBLE AS dates,
  count(*) FILTER (WHERE ${valid} AND contains(${c}, ','))::DOUBLE AS commas,
  count(*) FILTER (WHERE ${valid} AND regexp_matches(trim(${c}), '^-?0\\d'))::DOUBLE AS leading_zero
FROM ${quoteIdent(table)}`;
}

/**
 * Metin sütunu aslında sayı ya da tarih mi? Geçerli değerlerin en az %90'ı çevrilebiliyorsa evet.
 * Başında sıfır olan değerler (posta kodu, telefon) varsa sayı önerilmez: çevirmek bilgiyi siler.
 */
export function detectType(stats: TextStats): { target: "number" | "date"; style: "tr" | "en"; converted: number } | null {
  const valid = stats.nonNull - stats.placeholders;
  if (valid < TYPE_MIN_VALUES) return null;
  const style = stats.commas > 0 ? "tr" : "en";
  const numbers = style === "tr" ? stats.numTr : stats.numEn;
  if (stats.leadingZero === 0 && numbers / valid >= TYPE_MIN_SHARE) return { target: "number", style, converted: numbers };
  if (stats.dates / valid >= TYPE_MIN_SHARE) return { target: "date", style: "en", converted: stats.dates };
  return null;
}

const skipName = (c: ColumnProfile) => ID_NAME.test(c.name);

/**
 * Aykırı değerler: çeyrekler arası açıklığın 3 katı dışı. Tümü pozitif sütunlarda (fiyat, tutar) aralık logaritmik
 * ölçekte hesaplanır: bu veriler doğal olarak sağa çarpıktır ve düz ölçekte binlerce sıradan pahalı ürün "aykırı"
 * görünür, alt sınır da anlamsız biçimde negatife düşer.
 */
async function findOutliers(runner: HealthRunner, t: string, column: string): Promise<Issue | null> {
  const c = quoteIdent(column);
  const stats = (await runner.query(`SELECT min(${c})::DOUBLE AS lo, max(${c})::DOUBLE AS hi FROM ${t}`)).rows[0];
  const positive = num(stats?.lo) > 0;
  const scaled = positive ? `ln(${c})` : c;
  const q = (await runner.query(
    `SELECT quantile_cont(${scaled}, 0.25)::DOUBLE AS q1, quantile_cont(${scaled}, 0.75)::DOUBLE AS q3 FROM ${t}`,
  )).rows[0];
  const q1 = num(q?.q1);
  const q3 = num(q?.q3);
  const iqr = q3 - q1;
  if (!(iqr > 0)) return null;
  const back = (v: number) => (positive ? Math.exp(v) : v);
  const low = back(q1 - OUTLIER_IQR * iqr);
  const high = back(q3 + OUTLIER_IQR * iqr);
  const mid = back((q1 + q3) / 2);
  const outside = `${c} < ${low} OR ${c} > ${high}`;
  const count = num((await runner.query(`SELECT count(*)::DOUBLE AS n FROM ${t} WHERE ${outside}`)).rows[0]?.n);
  if (count === 0) return null;
  // En uçtakiler önce: pozitif sütunda uzaklık oransal ölçülür (1.000'in 10 katı ile 0,1'in onda biri eşit uzak).
  const distance = positive ? `abs(ln(${c}) - ln(${mid}))` : `abs(${c} - ${mid})`;
  const out = await runner.query(
    `SELECT DISTINCT ${c}::DOUBLE AS v, ${distance}::DOUBLE AS d FROM ${t} WHERE ${outside} ORDER BY d DESC LIMIT 5`,
  );
  return { kind: "outlier", id: `outlier:${column}`, column, count, low, high, examples: out.rows.map((r) => num(r.v)) };
}

/** Orijinal tabloyu tarar. `source` motordaki ham tablo adı (temizlenmişse yedek ad), `profile` orijinalin profili. */
export async function scanTable(runner: HealthRunner, source: string, profile: TableProfile): Promise<HealthReport> {
  const started = performance.now();
  const t = quoteIdent(source);
  const issues: Issue[] = [];
  const rows = profile.rowCount;

  const dup = (await runner.query(`SELECT count(*)::DOUBLE - (SELECT count(*) FROM (SELECT DISTINCT * FROM ${t}))::DOUBLE AS n FROM ${t}`)).rows[0];
  if (num(dup?.n) > 0) issues.push({ kind: "duplicates", id: "duplicates", count: num(dup.n) });

  for (const col of profile.columns) {
    const c = quoteIdent(col.name);

    if (col.kind === "text") {
      const s = (await runner.query(textStatsSql(source, col.name))).rows[0] ?? {};
      const stats: TextStats = {
        nonNull: num(s.non_null),
        placeholders: num(s.placeholders),
        numTr: num(s.num_tr),
        numEn: num(s.num_en),
        dates: num(s.dates),
        commas: num(s.commas),
        leadingZero: num(s.leading_zero),
      };

      if (stats.placeholders > 0) {
        const ex = await runner.query(
          `SELECT ${c} AS v, count(*)::DOUBLE AS n FROM ${t} WHERE ${isPlaceholderSql(c)} GROUP BY 1 ORDER BY 2 DESC LIMIT 5`,
        );
        issues.push({
          kind: "placeholder",
          id: `placeholder:${col.name}`,
          column: col.name,
          count: stats.placeholders,
          examples: ex.rows.map((r) => ({ value: String(r.v), count: num(r.n) })),
        });
      }

      const type = skipName(col) ? null : detectType(stats);
      if (type) {
        const expr = type.target === "number" ? numberSql(c, type.style) : dateSql(c);
        const valid = `${c} IS NOT NULL AND NOT (${isPlaceholderSql(c)})`;
        const failed = await runner.query(`SELECT DISTINCT ${c} AS v FROM ${t} WHERE ${valid} AND ${expr} IS NULL ORDER BY 1 LIMIT 5`);
        issues.push({
          kind: "type",
          id: `type:${col.name}`,
          column: col.name,
          target: type.target,
          style: type.style,
          converted: type.converted,
          failed: stats.nonNull - stats.placeholders - type.converted,
          failedExamples: failed.rows.map((r) => String(r.v)),
        });
      } else if (!skipName(col) && col.distinct >= 2 && col.distinct <= MAX_SPELLING_DISTINCT) {
        const key = spellingKeySql("raw");
        const res = await runner.query(
          `WITH v AS (SELECT ${c} AS raw, count(*)::DOUBLE AS n FROM ${t} WHERE ${c} IS NOT NULL AND NOT (${isPlaceholderSql(c)}) GROUP BY 1),
k AS (SELECT raw, n, ${key} AS key FROM v),
m AS (SELECT key FROM k GROUP BY key HAVING count(*) > 1 ORDER BY sum(n) DESC LIMIT ${MAX_SPELLING_GROUPS})
SELECT k.key, k.raw, k.n FROM k JOIN m USING (key) ORDER BY k.key, k.n DESC`,
        );
        const groups = groupSpelling(res.rows.map((r) => ({ key: String(r.key), value: String(r.raw), count: num(r.n) })));
        if (groups.length > 0) {
          issues.push({ kind: "spelling", id: `spelling:${col.name}`, column: col.name, groups, affected: spellingAffected(groups) });
        }
      }
    }

    if (col.kind === "numeric" && !col.identifier && !skipName(col) && col.distinct > 10) {
      const outlier = await findOutliers(runner, t, col.name);
      if (outlier) issues.push(outlier);
    }
  }

  // Eksik değerler en sonda; "N/A" gibi yazılar düzeltilince eksik sayısı artacağı için ayrıca söylenir.
  const nullable = profile.columns.filter((c) => c.nullPercent > 0);
  if (nullable.length > 0) {
    const parts = nullable.map((c, i) => `(count(*) - count(${quoteIdent(c.name)}))::DOUBLE AS m${i}`);
    const m = (await runner.query(`SELECT ${parts.join(", ")} FROM ${t}`)).rows[0] ?? {};
    nullable.forEach((c, i) => {
      const count = num(m[`m${i}`]);
      if (count > 0) issues.push({ kind: "missing", id: `missing:${c.name}`, column: c.name, count, share: rows > 0 ? count / rows : 0 });
    });
  }

  return { table: profile.table, rowCount: rows, issues, ms: Math.round(performance.now() - started) };
}

/**
 * Seçilen düzeltmelerden temiz görünümün SELECT'ini kurar. Sütun adları ve sırası korunur.
 * Sıra: boş yerine geçen yazı → NULL, yazım birleştirme, tür çevirme; en son tekrar eden satırlar atılır.
 */
export function buildCleanSql(source: string, columns: string[], fixes: FixableIssue[]): string {
  const byColumn = new Map<string, FixableIssue[]>();
  for (const f of fixes) if (f.kind !== "duplicates") byColumn.set(f.column, [...(byColumn.get(f.column) ?? []), f]);
  const order = { placeholder: 0, spelling: 1, type: 2, duplicates: 3 } as const;

  const select = columns.map((name) => {
    let expr = quoteIdent(name);
    const list = (byColumn.get(name) ?? []).sort((a, b) => order[a.kind] - order[b.kind]);
    if (list.length === 0) return expr;
    for (const f of list) {
      if (f.kind === "placeholder") expr = `CASE WHEN ${isPlaceholderSql(expr)} THEN NULL ELSE ${expr} END`;
      if (f.kind === "spelling") {
        const whens = f.groups.flatMap((g) =>
          g.variants.filter((v) => v.value !== g.canonical).map((v) => `WHEN ${sqlString(v.value)} THEN ${sqlString(g.canonical)}`),
        );
        if (whens.length > 0) expr = `CASE ${expr} ${whens.join(" ")} ELSE ${expr} END`;
      }
      if (f.kind === "type") expr = f.target === "number" ? numberSql(expr, f.style) : dateSql(expr);
    }
    return `${expr} AS ${quoteIdent(name)}`;
  });
  const distinct = fixes.some((f) => f.kind === "duplicates") ? "DISTINCT " : "";
  return `SELECT ${distinct}${select.join(", ")} FROM ${quoteIdent(source)}`;
}
