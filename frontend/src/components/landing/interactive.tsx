"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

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
