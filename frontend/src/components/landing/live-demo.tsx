"use client";

import { Bot, Check, HardDrive, Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useInView, useReducedMotion } from "./motion";

/*
 * Karşılamadaki canlı demo: bir sorunun yolculuğu döngü hâlinde oynar.
 * Sayılar e-ticaret demo verisinden (eticaret_satis.parquet, kategori bazında SUM(toplam_tutar), milyon).
 */
const QUESTION = "Kategori bazında toplam satış tutarı?";
const BARS: [string, number][] = [
  ["Elektronik", 29.3],
  ["Giyim", 6.4],
  ["Ev & Yaşam", 5.9],
  ["Spor", 5.5],
  ["Kozmetik", 2.3],
  ["Kitap", 0.6],
];
const SCHEMA = ["kategori · METİN", "toplam_tutar · SAYI", "siparis_tarihi · TARİH"];

const TICK = 100; // ms
const T_TYPED = 22; // soru yazıldı
const T_SCHEMA = 26; // şema yola çıktı
const T_SQL = 46; // SQL geri geldi
const T_CHECK = 58; // denetlendi
const T_RESULT = 66; // sonuç çizildi
const CYCLE = 120;

const STEPS = ["Sor", "Şema gider", "SQL döner", "Cihazında hesaplanır"];

export function LiveDemo() {
  const reduced = useReducedMotion();
  const [ref, visible] = useInView<HTMLDivElement>(false, "0px");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (reduced || !visible) return;
    const id = window.setInterval(() => setTick((t) => (t + 1) % CYCLE), TICK);
    return () => window.clearInterval(id);
  }, [reduced, visible]);

  const t = reduced ? CYCLE - 1 : tick;
  const typed = QUESTION.slice(0, Math.round((Math.min(t, T_TYPED) / T_TYPED) * QUESTION.length));
  const step = t < T_TYPED ? 0 : t < T_SQL ? 1 : t < T_RESULT ? 2 : 3;
  const schemaGoing = t >= T_SCHEMA;
  const sqlBack = t >= T_SQL;
  const checked = t >= T_CHECK;
  const result = t >= T_RESULT;

  return (
    <div ref={ref} className="relative">
      <div className="ambient-glow ambient-glow-emerald -left-10 top-10 size-72 opacity-60" aria-hidden />
      <figure
        aria-label="Canlı demo: soru modele gitmeden önce yalnızca şemaya dönüşür, hesap cihazda yapılır"
        className="relative flex min-w-0 flex-col gap-3 rounded-3xl border border-border/70 bg-card/85 p-4 shadow-xl backdrop-blur-md sm:p-5"
      >
        {/* Soru kutusu */}
        <div className="flex items-center gap-2 rounded-xl border border-border bg-background/70 px-3 py-2.5 font-mono text-[13px]">
          <span className="text-muted-foreground">›</span>
          <span className="min-w-0 truncate text-foreground">{typed}</span>
          <span className={cn("-ml-1 h-4 w-0.5 bg-foreground", t < T_TYPED && "animate-pulse", t >= T_TYPED && "opacity-0")} aria-hidden />
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-stretch gap-2 sm:gap-3">
          {/* Cihaz */}
          <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-local/30 bg-local-soft/40 p-2.5 sm:p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-local">
              <HardDrive className="size-3.5" aria-hidden />
              Cihazın
              <Lock className="ml-auto size-3" aria-hidden />
            </div>
            {result ? (
              <div className="flex flex-col gap-1">
                {BARS.map(([k, v], i) => (
                  <div key={k} className="grid grid-cols-[3.6rem_1fr] items-center gap-1.5 text-[9.5px] sm:grid-cols-[4.2rem_1fr] sm:text-[10px]">
                    <span className="truncate text-muted-foreground">{k}</span>
                    <span className="h-2 rounded-r-full bg-muted/70">
                      <span
                        className="block h-full rounded-r-full bg-outbound/80 origin-left animate-[bar-grow_0.7s_ease-out_both]"
                        style={{ width: `${(v / BARS[0][1]) * 100}%`, animationDelay: `${i * 70}ms` }}
                      />
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-px overflow-hidden rounded-md bg-border/50 font-mono text-[9px]" aria-hidden>
                {["kategori", "tutar", "tarih"].map((h) => (
                  <span key={h} className={cn("truncate bg-card px-1 py-1 font-semibold text-foreground/80 transition-colors", schemaGoing && "bg-outbound-soft text-outbound")}>
                    {h}
                  </span>
                ))}
                {Array.from({ length: 15 }, (_, i) => (
                  <span key={i} className="bg-card px-1 py-1">
                    <span className="block h-1.5 rounded bg-muted-foreground/20 blur-[1px]" style={{ width: `${45 + ((i * 37) % 50)}%` }} />
                  </span>
                ))}
              </div>
            )}
            <p className="mt-auto font-mono text-[9.5px] text-local">26.403 satır burada kalır</p>
          </div>

          {/* Kanal */}
          <div className="relative flex w-8 flex-col items-center justify-center sm:w-12" aria-hidden>
            <div className="h-full w-px bg-gradient-to-b from-transparent via-border to-transparent" />
            {schemaGoing && !sqlBack && (
              <span className="absolute top-1/3 size-2.5 rounded-full bg-outbound shadow-[0_0_12px] shadow-outbound animate-[packet-right_1s_ease-in-out_infinite]" />
            )}
            {sqlBack && !result && (
              <span className="absolute top-2/3 size-2.5 rounded-full bg-local shadow-[0_0_12px] shadow-local animate-[packet-left_1s_ease-in-out_infinite]" />
            )}
          </div>

          {/* Model */}
          <div className="flex min-w-0 flex-col gap-2 rounded-2xl border border-outbound/30 bg-outbound-soft/40 p-2.5 sm:p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-outbound">
              <Bot className="size-3.5" aria-hidden />
              Model
            </div>
            <div className="flex flex-col gap-1">
              {SCHEMA.map((s, i) => (
                <span
                  key={s}
                  className={cn(
                    "truncate rounded-md border border-outbound/25 bg-card px-1.5 py-0.5 font-mono text-[9px] text-outbound transition-all duration-500",
                    schemaGoing ? "translate-x-0 opacity-100" : "-translate-x-6 opacity-0",
                  )}
                  style={{ transitionDelay: schemaGoing ? `${i * 180}ms` : "0ms" }}
                >
                  {s}
                </span>
              ))}
            </div>
            <pre
              className={cn(
                "overflow-hidden rounded-md bg-background/80 px-1.5 py-1 font-mono text-[8.5px] leading-snug text-foreground/85 transition-opacity duration-500 sm:text-[9px]",
                sqlBack ? "opacity-100" : "opacity-0",
              )}
            >{`SELECT kategori,
  SUM(toplam_tutar)
GROUP BY 1`}</pre>
            <span
              className={cn(
                "mt-auto inline-flex items-center gap-1 self-start rounded-full bg-local-soft px-2 py-0.5 text-[9.5px] font-semibold text-local transition-all duration-300",
                checked ? "scale-100 opacity-100" : "scale-75 opacity-0",
              )}
            >
              <Check className="size-3" aria-hidden /> denetlendi
            </span>
            <p className="font-mono text-[9.5px] text-outbound">0 veri satırı gördü</p>
          </div>
        </div>

        {/* Cevap cümlesi */}
        <p
          className={cn(
            "rounded-xl border border-border bg-background/70 px-3 py-2 text-sm transition-all duration-500",
            result ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
          )}
        >
          En yüksek toplam tutar: <b>Elektronik</b> <span className="font-mono">(29,3 Mn)</span>
        </p>

        {/* Adım çizelgesi */}
        <ol className="grid grid-cols-4 gap-1.5" aria-hidden>
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-col gap-1">
              <span className={cn("h-1 rounded-full transition-colors duration-300", i <= step ? (i === 1 || i === 2 ? "bg-outbound" : "bg-local") : "bg-muted")} />
              <span className={cn("text-[9.5px] leading-tight transition-colors sm:text-[10.5px]", i === step ? "font-semibold text-foreground" : "text-muted-foreground")}>{s}</span>
            </li>
          ))}
        </ol>
      </figure>
    </div>
  );
}
