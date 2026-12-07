"use client";

import { BookOpen, Building2, Loader2, Pencil, Plus, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiError, requestGlossaryDefinitions, type SchemaPayload } from "@/lib/api";
import { DEFINITION_MAX, MAX_GLOSSARY, TERM_MAX, validateEntry, type GlossaryEntry } from "@/lib/glossary";
import { t } from "@/lib/i18n";

/**
 * İş terimleri sözlüğü penceresi. Kullanıcı yalnızca terimi yazar; tanımı model bu veri setinin şemasına göre yazar
 * (genel anlam + bu veride hangi sütunla hesaplandığı). Şirketine özel bir anlam varsa kullanıcı tanımı kendisi yazar
 * veya düzenler. Tanımlama isteğine yalnızca şema gider; gövde "Modele ne gitti?" panelinde görünür.
 */
export function GlossaryDialog({
  open,
  onClose,
  entries,
  onChange,
  suggestions,
  schema,
}: {
  open: boolean;
  onClose: () => void;
  entries: GlossaryEntry[];
  onChange: (next: GlossaryEntry[]) => void;
  suggestions: GlossaryEntry[];
  /** Tanım isterken modele giden şema (sütun adı + tipi); veri satırı içermez. */
  schema: Pick<SchemaPayload, "columns" | "tables">;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const termRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [definition, setDefinition] = useState("");
  const [editing, setEditing] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [custom, setCustom] = useState(false);
  const [defining, setDefining] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<GlossaryEntry[]>([]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function resetForm() {
    setTerm("");
    setDefinition("");
    setEditing(undefined);
    setError(null);
    setCustom(false);
  }

  const apiMessage = (err: unknown) => (err instanceof ApiError ? err.message : t("Tanım alınamadı. Biraz sonra tekrar dene."));

  async function save() {
    if (defining) return;
    let text = definition;
    // Tanım boşsa model bu veriye göre açıklar; kullanıcı yazdıysa (şirketine özel) olduğu gibi kaydedilir.
    if (text.trim().length === 0) {
      const pre = validateEntry({ term, definition: "…tanım…" }, entries, editing);
      if (!pre.ok) {
        setError(pre.error);
        return;
      }
      setDefining(true);
      setError(null);
      try {
        const [first] = await requestGlossaryDefinitions({ terms: [pre.entry.term], schema });
        if (!first) throw new Error();
        text = first.definition;
      } catch (err) {
        setError(apiMessage(err));
        return;
      } finally {
        setDefining(false);
      }
    }
    const result = validateEntry({ term, definition: text }, entries, editing);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onChange(
      editing === undefined
        ? [...entries, result.entry]
        : entries.map((e) => (e.term === editing ? result.entry : e)),
    );
    resetForm();
    termRef.current?.focus();
  }

  async function suggest() {
    setSuggesting(true);
    setError(null);
    try {
      const got = await requestGlossaryDefinitions({ terms: [], schema });
      setAiSuggestions(got.map(({ term, definition }) => ({ term, definition })));
    } catch (err) {
      setError(apiMessage(err));
    } finally {
      setSuggesting(false);
    }
  }

  function edit(entry: GlossaryEntry) {
    setTerm(entry.term);
    setDefinition(entry.definition);
    setEditing(entry.term);
    setCustom(true);
    setError(null);
    termRef.current?.focus();
  }

  const lower = (s: string) => s.toLocaleLowerCase("tr-TR");
  const pool = [...aiSuggestions, ...suggestions.filter((s) => !aiSuggestions.some((a) => lower(a.term) === lower(s.term)))];
  const pending = pool.filter((s) => !entries.some((e) => lower(e.term) === lower(s.term)));
  const full = entries.length >= MAX_GLOSSARY && editing === undefined;

  return (
    <dialog
      ref={ref}
      onClose={() => {
        resetForm();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="glossary-title"
      className="m-auto w-[min(40rem,calc(100vw-2rem))] rounded-xl border bg-panel p-0 text-foreground backdrop:bg-black/40 open:animate-in open:fade-in open:zoom-in-95"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <header className="flex items-start gap-3 border-b px-5 py-4">
          <div className="flex flex-col gap-1">
            <h2 id="glossary-title" className="flex items-center gap-2 font-heading text-xl font-medium">
              <BookOpen className="size-5 text-outbound" aria-hidden />
              {t("İş terimleri sözlüğü")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t("Terimi yaz, yapay zekâ ne anlama geldiğini ve bu veride hangi sütunlarla hesaplandığını açıklasın. Şirketinde farklı bir anlamı varsa tanımı kendin yaz ya da düzenle.")}{" "}
              <span className="text-foreground">{t("Açıklama için yalnızca sütun adları ve tipleri gider; veri satırı gitmez.")}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto grid size-8 shrink-0 place-items-center rounded-md border bg-card text-muted-foreground hover:text-foreground"
            aria-label={t("Pencereyi kapat")}
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          {/* Ana sayfadaki soru formuyla karışmasın diye <form> değil; Enter terim alanında kaydeder. */}
          <div role="group" aria-label={t("Terim ekle")} className="flex flex-col gap-2 rounded-lg border bg-card p-3">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {t("Terim")}
              <input
                ref={termRef}
                value={term}
                maxLength={TERM_MAX}
                onChange={(e) => setTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void save();
                  }
                }}
                placeholder={t("ör. aktif müşteri")}
                className="rounded-md border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-outbound/60"
              />
            </label>
            {custom ? (
              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Building2 className="size-3.5" aria-hidden />
                  {t("Şirketine özel tanım")}
                </span>
                <textarea
                  value={definition}
                  rows={2}
                  maxLength={DEFINITION_MAX}
                  onChange={(e) => setDefinition(e.target.value)}
                  placeholder={t("Boş bırakırsan yapay zekâ açıklar. ör. Son 90 günde en az bir siparişi olan müşteri.")}
                  className="resize-none rounded-md border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-outbound/60"
                />
              </label>
            ) : (
              <button
                type="button"
                onClick={() => setCustom(true)}
                className="flex items-center gap-1.5 self-start text-xs text-muted-foreground hover:text-foreground"
              >
                <Building2 className="size-3.5" aria-hidden />
                {t("Şirketimde farklı bir anlamı var, tanımı kendim yazacağım")}
              </button>
            )}
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            )}
            <div className="flex items-center gap-2">
              <span className="mr-auto text-[11px] text-muted-foreground">
                {entries.length}/{MAX_GLOSSARY} terim
              </span>
              {editing !== undefined && (
                <button type="button" onClick={resetForm} className="rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-muted">
                  {t("Vazgeç")}
                </button>
              )}
              <button
                type="button"
                onClick={() => void save()}
                disabled={full || defining || term.trim().length === 0}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
              >
                {defining ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                ) : definition.trim().length === 0 ? (
                  <Wand2 className="size-3.5" aria-hidden />
                ) : editing === undefined ? (
                  <Plus className="size-3.5" aria-hidden />
                ) : (
                  <Pencil className="size-3.5" aria-hidden />
                )}
                {defining
                  ? t("Açıklanıyor…")
                  : definition.trim().length === 0
                    ? t("Açıkla ve ekle")
                    : editing === undefined
                      ? t("Ekle")
                      : t("Güncelle")}
              </button>
            </div>
          </div>

          {entries.length > 0 && (
            <ul aria-label={t("Tanımlı terimler")} className="flex flex-col gap-2">
              {entries.map((e) => (
                <li key={e.term} className="flex items-start gap-3 rounded-lg border border-outbound/40 bg-card p-3">
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm font-semibold">{e.term}</span>
                    <span className="text-xs text-muted-foreground">{e.definition}</span>
                  </span>
                  <span className="ml-auto flex shrink-0 gap-1">
                    <button
                      type="button"
                      onClick={() => edit(e)}
                      aria-label={t("{term} terimini düzenle", { term: e.term })}
                      className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onChange(entries.filter((x) => x.term !== e.term));
                        if (editing === e.term) resetForm();
                      }}
                      aria-label={`${e.term} terimini sil`}
                      className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={() => void suggest()}
            disabled={suggesting || entries.length >= MAX_GLOSSARY}
            className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-outbound/50 bg-outbound-soft/40 px-3 py-2 text-sm font-medium text-outbound transition-colors hover:bg-outbound-soft disabled:opacity-50"
          >
            {suggesting ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
            {suggesting ? t("Terimler hazırlanıyor…") : t("Bu veri için terimleri yapay zekâ önersin")}
          </button>

          {pending.length > 0 && (
            <section aria-labelledby="glossary-suggestions" className="flex flex-col gap-2">
              <h3 id="glossary-suggestions" className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {t("Bu veri için örnek terimler")}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {pending.map((s) => (
                  <li key={s.term}>
                    <button
                      type="button"
                      disabled={entries.length >= MAX_GLOSSARY}
                      onClick={() => onChange([...entries, s])}
                      className="flex w-full items-start gap-2 rounded-lg border border-dashed bg-card/60 p-2.5 text-left transition-colors hover:border-outbound/50 hover:bg-card disabled:opacity-50"
                    >
                      <Plus className="mt-0.5 size-3.5 shrink-0 text-outbound" aria-hidden />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-sm font-medium">{s.term}</span>
                        <span className="text-xs text-muted-foreground">{s.definition}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t px-5 py-3">
          <span className="mr-auto text-xs text-muted-foreground">
            {entries.length > 0 ? t("{n} terim · yalnızca soruda geçenler gider · bu tarayıcıda saklanır", { n: entries.length }) : t("Sözlük boş; modele yalnızca şema gider")}
          </span>
          {entries.length > 0 && (
            <button type="button" onClick={() => onChange([])} className="rounded-md border bg-card px-3 py-1.5 text-sm hover:bg-muted">
              {t("Sözlüğü temizle")}
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90">
            {t("Tamam")}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
