"use client";

import { CornerDownLeft, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
}

/**
 * Ctrl/⌘+K ile açılan hızlı komut penceresi: sayfalar, eylemler ve önerilen sorular tek arama kutusunda.
 * Oklarla gezilir, Enter çalıştırır, Esc ya da dışarı tıklamak kapatır.
 */
export function CommandPalette({ onClose, commands }: { onClose: () => void; commands: Command[] }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return commands;
    return commands.filter((c) => `${c.label} ${c.group}`.toLocaleLowerCase().includes(q));
  }, [commands, query]);

  // Pencere her açılışta yeniden kurulur (üst bileşen kapalıyken çizmez); arama kutusu boş ve odakta başlar.
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  function run(cmd: Command | undefined) {
    if (!cmd) return;
    onClose();
    cmd.run();
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      run(filtered[index]);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-slate-900/35 p-4 pt-[12vh] backdrop-blur-[1px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={t("Hızlı komut")} className="menu-surface w-full max-w-lg overflow-hidden rounded-xl" onKeyDown={onKey}>
        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-3">
          <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            placeholder={t("Sayfa, eylem veya soru ara…")}
            aria-label={t("Komut ara")}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-list"
            aria-activedescendant={filtered[index] ? `cmd-${filtered[index].id}` : undefined}
            className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">Esc</kbd>
        </div>
        <div id="command-list" ref={listRef} role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">{t("Eşleşen komut yok.")}</p>}
          {filtered.map((cmd, i) => {
            const heading = i === 0 || filtered[i - 1].group !== cmd.group ? cmd.group : null;
            return (
              <div key={cmd.id}>
                {heading && <p className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">{heading}</p>}
                <button
                  id={`cmd-${cmd.id}`}
                  type="button"
                  role="option"
                  aria-selected={i === index}
                  data-index={i}
                  onMouseMove={() => setIndex(i)}
                  onClick={() => run(cmd)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                    i === index ? "bg-outbound-soft text-outbound" : "text-foreground",
                  )}
                >
                  <span className="truncate font-medium">{cmd.label}</span>
                  {i === index ? (
                    <CornerDownLeft className="size-3.5 shrink-0" aria-hidden />
                  ) : (
                    cmd.hint && <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{cmd.hint}</span>
                  )}
                </button>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between border-t border-border bg-muted/50 px-3.5 py-2 text-[11px] text-muted-foreground">
          <span>{t("↑↓ ile gez • Enter ile seç")}</span>
          <span className="font-mono">Ctrl K</span>
        </div>
      </div>
    </div>
  );
}
