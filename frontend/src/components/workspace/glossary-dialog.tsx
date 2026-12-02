"use client";

import { Pencil, Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DEFINITION_MAX, MAX_GLOSSARY, TERM_MAX, validateEntry, type GlossaryEntry } from "@/lib/glossary";
import { t } from "@/lib/i18n";

/**
 * İş terimleri sözlüğü penceresi. Kullanıcı şirketine özgü terimleri tanımlar; tanımlar her soruda şemanın yanında
 * modele gider (gidenler "Modele ne gitti?" panelinde görünür). Demo setlerinde gerçek sütunlara dayanan örnek
 * terimler tek tıkla eklenebilir.
 */
export function GlossaryDialog({
  open,
  onClose,
  entries,
  onChange,
  suggestions,
}: {
  open: boolean;
  onClose: () => void;
  entries: GlossaryEntry[];
  onChange: (next: GlossaryEntry[]) => void;
  suggestions: GlossaryEntry[];
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const termRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [definition, setDefinition] = useState("");
  const [editing, setEditing] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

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
  }

  function save() {
    const result = validateEntry({ term, definition }, entries, editing);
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

  function edit(entry: GlossaryEntry) {
    setTerm(entry.term);
    setDefinition(entry.definition);
    setEditing(entry.term);
    setError(null);
    termRef.current?.focus();
  }

  const lower = (s: string) => s.toLocaleLowerCase("tr-TR");
  const pending = suggestions.filter((s) => !entries.some((e) => lower(e.term) === lower(s.term)));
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
            <h2 id="glossary-title" className="font-heading text-xl font-medium">
              {t("İş terimleri sözlüğü")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t("Şirketinde bir terim özel bir anlam taşıyorsa burada tanımla. Örneğin “aktif müşteri” senin için “son 90 günde sipariş veren” demekse, model bu tanımı kendi tahmini yerine uygular.")}{" "}
              <span className="text-foreground">{t("Bir terimin tanımı yalnızca o terim soruda geçtiğinde şemayla birlikte modele gider; veri satırı gitmez.")}</span>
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
                    save();
                  }
                }}
                placeholder={t("ör. aktif müşteri")}
                className="rounded-md border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-outbound/60"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              {t("Tanım")}
              <textarea
                value={definition}
                rows={2}
                maxLength={DEFINITION_MAX}
                onChange={(e) => setDefinition(e.target.value)}
                placeholder={t("ör. Son 90 günde en az bir siparişi olan müşteri.")}
                className="resize-none rounded-md border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-outbound/60"
              />
            </label>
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
                onClick={save}
                disabled={full || term.trim().length === 0 || definition.trim().length === 0}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
              >
                {editing === undefined ? <Plus className="size-3.5" aria-hidden /> : <Pencil className="size-3.5" aria-hidden />}
                {editing === undefined ? t("Ekle") : t("Güncelle")}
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
