"use client";

import { Bot, Check, HardDrive, MessageSquare, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { useInView, useReducedMotion } from "./motion";

/* ---------- Ne dışarı çıkar? ---------- */

type Mode = "sohbet" | "insightflow";

const HEAD = ["musteri", "sehir", "tutar", "tarih"];
const ROWS = [
  ["Ayşe K.", "İzmir", "1.240", "03.01"],
  ["Mehmet T.", "Bursa", "385", "03.01"],
  ["Elif S.", "Ankara", "2.910", "04.01"],
  ["Can D.", "İzmir", "760", "04.01"],
  ["Zeynep A.", "İstanbul", "4.105", "05.01"],
];

/** Aynı dosya iki yolla: sohbete yüklenince ne çıkar, InsightFlow'da ne çıkar. Kullanıcı dokunana kadar kendi kendine geçer. */
export function WhatLeaves() {
  const reduced = useReducedMotion();
  const [ref, visible] = useInView<HTMLDivElement>(false, "0px");
  const [mode, setMode] = useState<Mode>("sohbet");
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (touched || reduced || !visible) return;
    const id = window.setInterval(() => setMode((m) => (m === "sohbet" ? "insightflow" : "sohbet")), 3800);
    return () => window.clearInterval(id);
  }, [touched, reduced, visible]);

  const pick = (m: Mode) => {
    setTouched(true);
    setMode(m);
  };
  const leaks = mode === "sohbet";

  return (
    <div ref={ref} className="flex flex-col gap-5">
      <div role="tablist" aria-label="Karşılaştırma" className="mx-auto inline-flex rounded-2xl border border-border bg-card p-1 shadow-sm">
        {(
          [
            ["sohbet", "Dosyayı sohbete yükle", MessageSquare],
            ["insightflow", "InsightFlow ile sor", Sparkles],
          ] as const
        ).map(([m, label, Icon]) => (
          <button
            key={m}
            role="tab"
            aria-selected={mode === m}
            onClick={() => pick(m)}
            className={cn(
              "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors sm:px-4 sm:text-sm",
              mode === m ? (m === "sohbet" ? "bg-destructive/10 text-destructive" : "bg-local-soft text-local") : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <div className="grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr]">
        <Panel tone="local" icon={<HardDrive className="size-4" aria-hidden />} title="Senin bilgisayarın">
          <MiniTable dimRows={false} />
        </Panel>

        <div className="flex items-center justify-center" aria-hidden>
          <div className={cn("flex items-center gap-1 md:flex-col", leaks ? "text-destructive" : "text-local")}>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={cn("size-1.5 rounded-full bg-current", leaks ? "animate-[blink_1.2s_ease-in-out_infinite]" : "opacity-25")}
                style={{ animationDelay: `${i * 200}ms` }}
              />
            ))}
          </div>
        </div>

        <Panel tone={leaks ? "danger" : "outbound"} icon={<Bot className="size-4" aria-hidden />} title="Dışarıdaki yapay zekâ">
          <div className="grid grid-cols-4 gap-px overflow-hidden rounded-lg bg-border/50 font-mono text-[10px] sm:text-[11px]">
            {HEAD.map((h) => (
              <span key={h} className="truncate bg-outbound-soft px-2 py-1.5 font-semibold text-outbound">
                {h}
              </span>
            ))}
            {ROWS.flatMap((r, ri) =>
              r.map((c, ci) => (
                <span
                  key={`${ri}-${ci}`}
                  style={{ transitionDelay: leaks ? `${ri * 90}ms` : "0ms" }}
                  className={cn(
                    "truncate px-2 py-1.5 transition-all duration-500",
                    leaks ? "bg-destructive/10 text-foreground opacity-100" : "bg-card text-transparent opacity-40",
                  )}
                >
                  {c}
                </span>
              )),
            )}
          </div>
        </Panel>
      </div>

      <div className="mx-auto flex flex-col items-center gap-1 text-center" aria-live="polite">
        <p className={cn("font-heading text-5xl font-bold tracking-tight tabular-nums transition-colors sm:text-6xl", leaks ? "text-destructive" : "text-local")}>
          {leaks ? "26.403" : "0"}
        </p>
        <p className="text-sm text-muted-foreground">{leaks ? "satırın hepsi şirketin dışına çıktı" : "satır dışarı çıktı. Giden yalnızca sütun adları."}</p>
      </div>
    </div>
  );
}

function Panel({ tone, icon, title, children }: { tone: "local" | "outbound" | "danger"; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-w-0 flex-col gap-3 rounded-2xl border p-4 transition-colors duration-500",
        tone === "local" && "border-local/30 bg-local-soft/30",
        tone === "outbound" && "border-outbound/30 bg-outbound-soft/30",
        tone === "danger" && "border-destructive/40 bg-destructive/5",
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2 text-sm font-semibold",
          tone === "local" ? "text-local" : tone === "outbound" ? "text-outbound" : "text-destructive",
        )}
      >
        {icon}
        {title}
      </div>
      {children}
    </div>
  );
}

function MiniTable({ dimRows }: { dimRows: boolean }) {
  return (
    <div className="grid grid-cols-4 gap-px overflow-hidden rounded-lg bg-border/50 font-mono text-[10px] sm:text-[11px]">
      {HEAD.map((h) => (
        <span key={h} className="truncate bg-card px-2 py-1.5 font-semibold text-foreground/80">
          {h}
        </span>
      ))}
      {ROWS.flatMap((r, ri) =>
        r.map((c, ci) => (
          <span key={`${ri}-${ci}`} className={cn("truncate bg-card px-2 py-1.5 text-foreground/80", dimRows && "opacity-40")}>
            {c}
          </span>
        )),
      )}
    </div>
  );
}

/* ---------- Bilmece: hangisi doğru? ---------- */

/*
 * docs/eval: "Kaç riskli müşteri var?" (saas_musteri_churn).
 * Sözlüksüz koşu: churn_oldu = FALSE AND son_giristen_gun > 30 → 1.594
 * Sözlüklü koşu: ... AND nps_puani <= 6 (şirketin tanımı) → 31
 */
const ANSWERS = [
  {
    id: "a",
    value: "1.594",
    correct: false,
    sql: "WHERE churn_oldu = FALSE\n  AND son_giristen_gun > 30",
    why: "Model “riskli”yi kendisi tanımladı. Sorgu hatasız çalıştı, sayı yanlış.",
  },
  {
    id: "b",
    value: "31",
    correct: true,
    sql: "WHERE churn_oldu = FALSE\n  AND son_giristen_gun > 30\n  AND nps_puani <= 6",
    why: "Şirketin sözlükteki tanımı uygulandı: memnuniyeti de düşük olanlar.",
  },
];

export function Riddle() {
  const [picked, setPicked] = useState<string | null>(null);
  const revealed = picked !== null;

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="rounded-2xl border border-border bg-card px-5 py-3 font-heading text-xl font-semibold shadow-sm sm:text-2xl">&ldquo;Kaç riskli müşteri var?&rdquo;</div>

      <div className="grid w-full max-w-3xl gap-4 sm:grid-cols-2">
        {ANSWERS.map((a) => {
          const state = !revealed ? "idle" : a.correct ? "right" : "wrong";
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => setPicked(a.id)}
              disabled={revealed}
              aria-pressed={picked === a.id}
              className={cn(
                "group relative flex flex-col items-center gap-3 overflow-hidden rounded-3xl border bg-card p-6 text-center shadow-sm transition-all duration-500",
                state === "idle" && "cursor-pointer border-border hover:-translate-y-1 hover:border-foreground/30 hover:shadow-lg",
                state === "right" && "border-local/50 bg-local-soft/40 shadow-lg",
                state === "wrong" && "border-destructive/30 bg-destructive/5 opacity-80",
              )}
            >
              <span className="font-mono text-[11px] text-muted-foreground">Sorgu hatasız çalıştı ✓</span>
              <span
                className={cn(
                  "font-heading text-6xl font-bold tracking-tight tabular-nums transition-colors sm:text-7xl",
                  state === "wrong" && "text-muted-foreground line-through decoration-destructive/70",
                  state === "right" && "text-local",
                )}
              >
                {a.value}
              </span>
              <span className="text-sm text-muted-foreground">müşteri</span>
              <div className={cn("grid w-full transition-all duration-500", revealed ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                <div className="flex min-h-0 flex-col gap-2 overflow-hidden">
                  <pre className="rounded-lg bg-background/80 px-3 py-2 text-left font-mono text-[11px] leading-relaxed text-foreground/85">{a.sql}</pre>
                  <p className="flex items-start gap-1.5 text-left text-xs leading-relaxed text-foreground/85">
                    {a.correct ? <Check className="mt-0.5 size-3.5 shrink-0 text-local" aria-hidden /> : <X className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-hidden />}
                    {a.why}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <p className="min-h-6 max-w-xl text-center text-sm text-muted-foreground" aria-live="polite">
        {!revealed ? (
          "İkisi de aynı sorudan, aynı veriden çıktı. Hangisi doğru? Birini seç."
        ) : (
          <>
            {picked === "b" ? "Doğru. " : "Çoğu kişi böyle düşünür. "}
            Yanlış cevap hata vermez, bu yüzden InsightFlow terimin tanımını <b className="text-foreground">sana</b> sorar. Sözlükle bu tür sorularda doğru
            cevap <b className="text-foreground">1/9&apos;dan 8/9&apos;a</b> çıktı.
          </>
        )}
      </p>
      {revealed && (
        <button type="button" onClick={() => setPicked(null)} className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
          Tekrar dene
        </button>
      )}
    </div>
  );
}
