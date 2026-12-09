import { quoteIdent } from "./profile";
import { MAX_SHARED_VALUES, normalizeValues } from "./sample-values";
import type { ColumnProfile, QueryResult } from "./types";

/**
 * Boş sonuç teşhisi. Model satırları görmediği için filtreye verideki yazımla tutmayan bir değer yazabilir
 * ("kredi kartı" ↔ Card, "amerikano" ↔ Americano). Sonuç boşsa SQL'deki metin sabitleri TARAYICIDA, yerel veriyle
 * karşılaştırılır; veride hiç geçmeyen sabit için o sütunun gerçek (veya en yakın) değerleri bulunur. Bu değerler
 * modele kendiliğinden gitmez: kullanıcı "paylaşıp yeniden sor" derse o sütun için gönderilir.
 */
export interface ValueMiss {
  table: string;
  column: string;
  /** Modelin filtreye yazdığı değer (LIKE jokerleri temizlenmiş). */
  literal: string;
  /** Sütunun değerleri: az kategorili sütunda hepsi (sıklık sırasıyla), değilse sabite en çok benzeyenler. */
  candidates: string[];
  /** true: `candidates` sütunun tüm değerleri (paylaşım panelindeki gibi kalıcı paylaşılabilir). */
  complete: boolean;
}

export interface MissTable {
  table: string;
  columns: ColumnProfile[];
}

interface Runner {
  query(sql: string): Promise<QueryResult>;
}

const sqlString = (text: string) => `'${text.replace(/'/g, "''")}'`;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Benzer sayılacak en düşük Jaro-Winkler benzerliği (çok kategorili sütunlarda aday seçimi). */
const MIN_SIMILARITY = 0.75;

interface Literal {
  value: string;
  /** Joker içeriyordu (LIKE/ILIKE kalıbı). */
  pattern: boolean;
  index: number;
}

/** SQL'deki tek tırnaklı metin sabitleri; tarih/sayı ve boş olanlar atlanır. */
export function stringLiterals(sql: string): Literal[] {
  const out: Literal[] = [];
  for (const m of sql.matchAll(/'((?:[^']|'')*)'/g)) {
    const raw = m[1].replace(/''/g, "'");
    const value = raw.replace(/^%+|%+$/g, "").trim();
    if (!value || value.length > 60) continue;
    if (/^[\d\s.,:/+-]+$/.test(value) || /^\d{4}-\d{2}/.test(value)) continue;
    out.push({ value, pattern: raw.includes("%"), index: m.index ?? 0 });
  }
  return out;
}

/** Sabitten önce SQL'de en son anılan metin sütunu: filtrenin sütunu kabul edilir (col = '…', col ILIKE '…', col IN (…)). */
export function columnBefore(sql: string, index: number, names: string[]): string | null {
  const before = sql.slice(0, index);
  let best: { name: string; at: number } | null = null;
  for (const name of names) {
    const re = new RegExp(`(?:"${escapeRe(name.replace(/"/g, '""'))}"|(?<![\\w"])${escapeRe(name)}(?![\\w"]))`, "gi");
    for (const m of before.matchAll(re)) {
      const at = m.index ?? 0;
      if (!best || at > best.at) best = { name, at };
    }
  }
  return best?.name ?? null;
}

export async function findValueMisses(runner: Runner, sql: string, tables: MissTable[]): Promise<ValueMiss[]> {
  const literals = stringLiterals(sql);
  if (!literals.length) return [];
  const textCols = tables.flatMap((t) => t.columns.filter((c) => c.kind === "text" && !c.identifier).map((c) => ({ table: t.table, col: c })));
  const names = [...new Set(textCols.map((x) => x.col.name))];
  const misses: ValueMiss[] = [];
  const seen = new Set<string>();

  for (const lit of literals) {
    const name = columnBefore(sql, lit.index, names);
    if (!name) continue;
    const owners = textCols.filter((x) => x.col.name === name);
    const key = `${name}\u0000${lit.value.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    let found = false;
    for (const { table } of owners) {
      const c = `CAST(${quoteIdent(name)} AS VARCHAR)`;
      const cond = lit.pattern ? `${c} ILIKE ${sqlString(`%${lit.value}%`)}` : `lower(trim(${c})) = lower(${sqlString(lit.value)})`;
      const n = Number((await runner.query(`SELECT count(*)::DOUBLE AS n FROM ${quoteIdent(table)} WHERE ${cond}`)).rows[0]?.n ?? 0);
      if (n > 0) {
        found = true;
        break;
      }
    }
    if (found) continue;

    const { table, col } = owners[0];
    const c = quoteIdent(name);
    const complete = col.distinct <= MAX_SHARED_VALUES;
    const res = complete
      ? await runner.query(
          `SELECT ${c}::VARCHAR AS v FROM ${quoteIdent(table)} WHERE ${c} IS NOT NULL GROUP BY 1 ORDER BY count(*) DESC, 1 LIMIT ${MAX_SHARED_VALUES}`,
        )
      : await runner.query(
          `SELECT v FROM (SELECT DISTINCT ${c}::VARCHAR AS v FROM ${quoteIdent(table)} WHERE ${c} IS NOT NULL)
           WHERE jaro_winkler_similarity(lower(trim(v)), lower(${sqlString(lit.value)})) >= ${MIN_SIMILARITY}
           ORDER BY jaro_winkler_similarity(lower(trim(v)), lower(${sqlString(lit.value)})) DESC, v LIMIT ${MAX_SHARED_VALUES}`,
        );
    const candidates = normalizeValues(res.rows.map((r) => r.v));
    misses.push({ table, column: name, literal: lit.value, candidates, complete });
  }
  return misses;
}
