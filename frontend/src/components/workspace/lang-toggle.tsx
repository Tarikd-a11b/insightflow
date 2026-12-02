"use client";

import { getLang, switchLang, t, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** EN | TR seçici. Dil değişince sayfa yenilenir (bkz. lib/i18n.ts). */
export function LangToggle() {
  const current = getLang();
  const options: { lang: Lang; label: string; title: string }[] = [
    { lang: "en", label: "EN", title: t("İngilizce'ye geç") },
    { lang: "tr", label: "TR", title: t("Türkçe'ye geç") },
  ];
  return (
    <div role="group" aria-label={t("Dil")} className="flex h-8 items-center overflow-hidden rounded-md border bg-card text-[11px] font-semibold">
      {options.map((o) => (
        <button
          key={o.lang}
          type="button"
          lang={o.lang}
          aria-pressed={current === o.lang}
          aria-label={o.title}
          title={o.title}
          onClick={() => current !== o.lang && switchLang(o.lang)}
          className={cn(
            "h-full px-2 transition-colors",
            current === o.lang ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
