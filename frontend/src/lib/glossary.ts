import { t } from "@/lib/i18n";
/**
 * İş terimleri sözlüğü. Kullanıcı şirketine özgü terimleri tanımlar ("aktif müşteri" → "son 90 günde sipariş veren");
 * tanımlar modele şemanın yanında gider ve model soruyu yorumlarken genel varsayımı yerine bunları uygular.
 * Gidenler kullanıcının kendi yazdığı metinlerdir, veri satırı değildir. Sözlük bu tarayıcıda, veri seti adına
 * göre saklanır; hiçbir sunucuda tutulmaz.
 */

export interface GlossaryEntry {
  term: string;
  definition: string;
}

// Sunucudaki sınırlarla aynı (backend/src/insightflow/schemas.py: GlossaryEntry).
export const MAX_GLOSSARY = 15;
export const TERM_MIN = 2;
export const TERM_MAX = 40;
export const DEFINITION_MIN = 3;
export const DEFINITION_MAX = 300;

const CONTROL_CHARS = new RegExp(`[${String.fromCharCode(0)}-${String.fromCharCode(31)}]+`, "g");

const clean = (s: string) => s.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
const key = (term: string) => clean(term).toLocaleLowerCase("tr-TR");

/** Girdiyi sunucunun kabul edeceği biçime getirir; geçersizse nedenini döndürür. */
export function validateEntry(
  entry: GlossaryEntry,
  existing: GlossaryEntry[],
  editingTerm?: string,
): { ok: true; entry: GlossaryEntry } | { ok: false; error: string } {
  const term = clean(entry.term);
  const definition = clean(entry.definition);
  if (term.length < TERM_MIN || term.length > TERM_MAX) return { ok: false, error: t("Terim {min}–{max} karakter olmalı.", { min: TERM_MIN, max: TERM_MAX }) };
  if (definition.length < DEFINITION_MIN || definition.length > DEFINITION_MAX) {
    return { ok: false, error: t("Tanım {min}–{max} karakter olmalı.", { min: DEFINITION_MIN, max: DEFINITION_MAX }) };
  }
  const others = existing.filter((e) => editingTerm === undefined || key(e.term) !== key(editingTerm));
  if (others.some((e) => key(e.term) === key(term))) return { ok: false, error: t("Bu terim sözlükte zaten var.") };
  if (others.length >= MAX_GLOSSARY) return { ok: false, error: t("Sözlükte en fazla {n} terim olabilir.", { n: MAX_GLOSSARY }) };
  return { ok: true, entry: { term, definition } };
}

/** Bozuk veya elle değiştirilmiş kayıtları ayıklar: yalnızca geçerli, benzersiz ilk 15 girdi kalır. */
export function sanitizeGlossary(raw: unknown): GlossaryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: GlossaryEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { term, definition } = item as Record<string, unknown>;
    if (typeof term !== "string" || typeof definition !== "string") continue;
    const result = validateEntry({ term, definition }, out);
    if (result.ok) out.push(result.entry);
  }
  return out;
}

const FOLD: Record<string, string> = { I: "ı", İ: "i", â: "a", î: "i", û: "u", Â: "a", Î: "i", Û: "u" };

function words(text: string): string[] {
  const folded = [...text].map((ch) => FOLD[ch] ?? ch).join("").toLocaleLowerCase("tr-TR");
  return folded.match(/[\p{L}\p{N}]+/gu) ?? [];
}

/**
 * Terimin her kelimesi metinde bir kelimenin başında geçiyor mu? Türkçe çekim ekleri için önek eşleşmesi:
 * "büyük sipariş" ↔ "büyük siparişlerin". backend/src/insightflow/llm.py içindeki `term_in_text` ile aynı kural.
 */
export function termInText(term: string, text: string): boolean {
  const ws = words(text);
  return words(term).every((t) => ws.some((w) => w.startsWith(t)));
}

/**
 * Yalnızca soruda (veya takip zincirindeki önceki sorularda) geçen terimler gönderilir. Ölçüm: bütün sözlük
 * gönderildiğinde model alakasız tanımları da uyguluyordu ("toplam ciro" sorusuna "net ciro" tanımı).
 */
export function relevantGlossary(glossary: GlossaryEntry[], question: string, history: { question: string }[] = []): GlossaryEntry[] {
  const text = [question, ...history.map((h) => h.question)].join(" ");
  return glossary.filter((g) => termInText(g.term, text));
}

const STORAGE_PREFIX = "insightflow.glossary.v1:";

/** Gizli pencerede veya engellenmiş site verisinde depolama atabilir; o zaman sözlük oturumluk kalır. */
export function loadGlossary(dataset: string): GlossaryEntry[] {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + dataset);
    return raw ? sanitizeGlossary(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
}

export function saveGlossary(dataset: string, entries: GlossaryEntry[]): void {
  try {
    if (entries.length) localStorage.setItem(STORAGE_PREFIX + dataset, JSON.stringify(entries));
    else localStorage.removeItem(STORAGE_PREFIX + dataset);
  } catch {
    // Depolama yoksa sözlük yalnızca bu oturumda geçerli olur.
  }
}
