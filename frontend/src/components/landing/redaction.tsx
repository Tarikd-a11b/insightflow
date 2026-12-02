"use client";

import { Bot, HardDrive } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useInView, useReducedMotion } from "./motion";

/*
 * Karşılamanın imza öğesi: aynı tablo iki gözle.
 * Satırlar eticaret_satis.parquet'in ilk altı siparişi (gerçek demo verisi).
 * "Yapay zekânın gördüğü" görünümünde değerler sansür çubuğuna döner; yalnızca sütun adı ve türü kalır.
 */

type View = "sen" | "model";

const COLS: { name: string; type: string; w: string; hideSm?: boolean; num?: boolean }[] = [
  { name: "siparis_tarihi", type: "TARİH", w: "26%" },
  { name: "sehir", type: "METİN", w: "16%" },
  { name: "kategori", type: "METİN", w: "18%" },
  { name: "kanal", type: "METİN", w: "21%", hideSm: true },
  { name: "toplam_tutar", type: "SAYI", w: "19%", num: true },
];

const ROWS = [
  ["01.01.2024", "İstanbul", "Giyim", "Mobil Uygulama", "260,03"],
  ["01.01.2024", "Adana", "Ev & Yaşam", "Web", "1.044,51"],
  ["01.01.2024", "İstanbul", "Giyim", "Pazaryeri", "1.044,80"],
  ["01.01.2024", "İstanbul", "Kitap", "Web", "891,21"],
  ["01.01.2024", "İstanbul", "Giyim", "Mobil Uygulama", "3.600,10"],
  ["01.01.2024", "İzmir", "Giyim", "Mobil Uygulama", "486,71"],
];

export function Redaction() {
  const reduced = useReducedMotion();
  const [ref, visible] = useInView<HTMLDivElement>(false, "0px");
  const [view, setView] = useState<View>("sen");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (touched || reduced || !visible) return;
    const id = window.setInterval(() => setView((v) => (v === "sen" ? "model" : "sen")), 3600);
    return () => window.clearInterval(id);
  }, [touched, reduced, visible]);

  const pick = (v: View) => {
    setTouched(true);
    setView(v);
  };
  const hidden = view === "model";

  return (
    <div ref={ref} className="flex min-w-0 flex-col gap-3">
      <div role="tablist" aria-label="Tabloyu kimin gözüyle göster" className="inline-flex self-start rounded-xl border border-border bg-card p-1 shadow-sm">
        {(
          [
            ["sen", "Senin gördüğün", HardDrive],
            ["model", "Yapay zekânın gördüğü", Bot],
          ] as const
        ).map(([v, label, Icon]) => (
          <button
            key={v}
            role="tab"
            type="button"
            aria-selected={view === v}
            onClick={() => pick(v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm",
              view === v ? (v === "sen" ? "bg-local-soft text-local" : "bg-outbound-soft text-outbound") : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <figure
        className={cn(
          "overflow-hidden rounded-2xl border bg-card shadow-xl transition-colors duration-500",
          hidden ? "border-outbound/40" : "border-local/40",
        )}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/40 px-4 py-2 font-mono text-[11px] text-muted-foreground">
          <span>eticaret_satis.parquet</span>
          <span>26.403 satır · 11 sütun</span>
        </div>
        <table className="w-full table-fixed border-collapse font-mono text-[11px] sm:text-xs">
          <caption className="sr-only">
            {hidden ? "Yapay zekâya yalnızca sütun adları ve türleri gider, değerler gitmez." : "Dosyanın ilk altı satırı, senin cihazında."}
          </caption>
          <colgroup>
            {COLS.map((c) => (
              <col key={c.name} className={cn(c.hideSm && "hidden sm:table-column")} style={{ width: c.w }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {COLS.map((c) => (
                <th
                  key={c.name}
                  scope="col"
                  className={cn(
                    "border-b border-border/70 px-3 py-2 text-left align-top font-semibold transition-colors duration-500",
                    c.hideSm && "hidden sm:table-cell",
                    hidden ? "bg-outbound-soft text-outbound" : "text-foreground",
                  )}
                >
                  <span className="block truncate">{c.name}</span>
                  <span className={cn("block text-[10px] font-normal transition-opacity duration-500", hidden ? "opacity-80" : "opacity-0")}>{c.type}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r, ri) => (
              <tr key={ri} className="border-b border-border/40 last:border-0">
                {r.map((cell, ci) => (
                  <td key={ci} className={cn("px-3 py-2", COLS[ci].hideSm && "hidden sm:table-cell", COLS[ci].num && "text-right")}>
                    <span className="relative inline-block max-w-full align-middle">
                      <span className={cn("block truncate transition-colors duration-300", hidden ? "text-transparent" : "text-foreground/85")}>{cell}</span>
                      <span
                        aria-hidden
                        className={cn(
                          "absolute inset-x-0 top-1/2 h-[1.05em] -translate-y-1/2 rounded-[3px] bg-foreground/85 transition-transform duration-300 ease-out",
                          COLS[ci].num ? "origin-right" : "origin-left",
                          hidden ? "scale-x-100" : "scale-x-0",
                        )}
                        style={{ transitionDelay: hidden ? `${ri * 55 + ci * 30}ms` : "0ms" }}
                      />
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </figure>

      <p className="text-sm" aria-live="polite">
        {hidden ? (
          <>
            <b className="text-outbound">0 satır</b> <span className="text-muted-foreground">modele gider. Giden yalnızca sütun adları ve türleri.</span>
          </>
        ) : (
          <>
            <b className="text-local">26.403 satır</b> <span className="text-muted-foreground">tarayıcında açılır ve orada kalır.</span>
          </>
        )}
      </p>
    </div>
  );
}
