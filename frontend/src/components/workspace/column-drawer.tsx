"use client";

import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { ColumnKind, TableProfile } from "@/lib/data/types";
import { formatInt } from "@/lib/format";
import { t } from "@/lib/i18n";

export const KIND_LABEL: Record<ColumnKind, string> = {
  numeric: t("SAYI"),
  temporal: t("TARİH"),
  boolean: t("E/H"),
  text: t("METİN"),
  other: t("DİĞER"),
};

/** Sağdan açılan şema çekmecesi: tıklanan sütun soru kutusuna @etiket olarak eklenir. */
export function ColumnDrawer({
  open,
  onClose,
  tables,
  onInsert,
}: {
  open: boolean;
  onClose: () => void;
  tables: TableProfile[];
  onInsert: (column: string) => void;
}) {
  const [query, setQuery] = useState("");
  const multi = tables.length > 1;
  const total = tables.reduce((n, tb) => n + tb.columns.length, 0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const groups = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    return tables
      .map((tb) => ({
        table: tb.table,
        columns: tb.columns.filter((c) => !q || c.name.toLocaleLowerCase().includes(q) || KIND_LABEL[c.kind].toLocaleLowerCase().includes(q)),
      }))
      .filter((g) => g.columns.length > 0);
  }, [tables, query]);

  if (!open) return null;

  return (
    <aside
      aria-label={t("Tablo şeması")}
      className="absolute inset-y-0 right-0 z-30 flex w-72 max-w-[85vw] flex-col border-l border-border bg-card shadow-xl animate-in slide-in-from-right-4 fade-in duration-150"
    >
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <h3 className="text-xs font-semibold text-foreground">{t("Tablo şeması ({n} sütun)", { n: total })}</h3>
          <p className="text-[11px] text-muted-foreground">{t("Soruya @etiket olarak eklemek için tıkla")}</p>
        </div>
        <button type="button" onClick={onClose} aria-label={t("Şemayı kapat")} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div className="border-b border-border/70 p-2.5">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("Sütun adı veya tipi ara…")}
          aria-label={t("Sütun ara")}
          className="w-full rounded-md border border-border bg-muted/60 px-2.5 py-1.5 text-xs outline-none focus:border-outbound"
        />
      </div>
      <div className="flex-1 overflow-y-auto p-2">
        {groups.map((g) => (
          <div key={g.table} className="mb-2">
            {multi && <p className="px-2.5 pt-1 pb-1 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">{g.table}</p>}
            {g.columns.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => onInsert(c.name)}
                className="flex w-full items-center justify-between gap-2 rounded-md border border-transparent px-2.5 py-2 text-left text-xs transition-colors hover:border-border hover:bg-muted/60"
              >
                <span className="min-w-0">
                  <span className="block truncate font-mono font-medium text-foreground">{c.name}</span>
                  <span className="block font-mono text-[10px] text-muted-foreground tabular">
                    {t("%{pct} dolu • {n} farklı", { pct: formatInt(Math.round(100 - c.nullPercent)), n: formatInt(c.distinct) })}
                  </span>
                </span>
                <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{KIND_LABEL[c.kind]}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </aside>
  );
}
