"use client";

import { ArrowRight, Menu, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/workspace/theme-toggle";
import { cn } from "@/lib/utils";

export const SECTIONS: [id: string, label: string][] = [
  ["sorun", "Sorun"],
  ["yaklasim", "Yaklaşım"],
  ["nasil", "Nasıl çalışır"],
  ["sonuclar", "Sonuçlar"],
  ["ozellikler", "Neler yapılır"],
  ["sinirlar", "Sınırlar"],
];

export function LandingHeader() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-40 border-b border-border/75 bg-panel/85 backdrop-blur-2xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <a href="#ust" className="flex items-center gap-2 font-heading text-lg font-bold tracking-tight text-foreground" aria-label="InsightFlow, sayfanın başı">
          <span className="size-2 rounded-full bg-local animate-pulse" aria-hidden />
          <span>
            Insight<span className="text-local">Flow</span>
          </span>
        </a>

        <nav aria-label="Bölümler" className="hidden items-center gap-1 lg:flex">
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={`#${id}`} className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
              {label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/uygulama"
            className="hidden items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm transition-transform hover:scale-[1.03] active:scale-95 sm:inline-flex"
          >
            Uygulamayı aç
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="landing-menu"
            aria-label={open ? "Bölüm menüsünü kapat" : "Bölüm menüsünü aç"}
            className="grid size-8 place-items-center rounded-lg border border-border/70 bg-card text-foreground hover:bg-muted lg:hidden"
          >
            {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
          </button>
        </div>
      </div>

      <nav
        id="landing-menu"
        aria-label="Bölümler"
        className={cn("border-t border-border/60 bg-panel/95 px-4 py-2 lg:hidden", open ? "block" : "hidden")}
      >
        <ul className="flex flex-col">
          {SECTIONS.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} onClick={() => setOpen(false)} className="block rounded-lg px-2 py-2 text-sm text-foreground hover:bg-muted">
                {label}
              </a>
            </li>
          ))}
          <li>
            <Link href="/uygulama" className="mt-1 flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-semibold text-local hover:bg-muted">
              Uygulamayı aç <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
