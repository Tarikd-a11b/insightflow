"use client";

import { Bot, HardDrive } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

/*
 * "Sor, gör": üç hazır soru. Sonuçlar eticaret_satis.parquet üzerinde DuckDB ile hesaplandı (02.12.2026).
 * SQL'ler bu sorunun doğru sorgusudur; model her koşuda harfiyen aynısını yazmayabilir.
 */

type Q = {
  id: string;
  question: string;
  sql: string;
  kind: "h" | "v";
  unit: string;
  rows: [string, number][];
  answer: [lead: string, value: string];
};

const QUESTIONS: Q[] = [
  {
    id: "kategori",
    question: "Kategori bazında toplam satış ne kadar?",
    sql: "SELECT kategori,\n       SUM(toplam_tutar) AS toplam\nFROM data\nGROUP BY kategori\nORDER BY toplam DESC",
    kind: "h",
    unit: "Mn TL",
    rows: [
      ["Elektronik", 29.3],
      ["Giyim", 6.4],
      ["Ev & Yaşam", 5.9],
      ["Spor", 5.5],
      ["Kozmetik", 2.3],
      ["Kitap", 0.6],
    ],
    answer: ["En yüksek toplam satış", "Elektronik, 29,3 Mn TL"],
  },
  {
    id: "sehir",
    question: "En çok sipariş hangi şehirden geliyor?",
    sql: "SELECT sehir,\n       COUNT(*) AS siparis\nFROM data\nGROUP BY sehir\nORDER BY siparis DESC\nLIMIT 6",
    kind: "h",
    unit: "sipariş",
    rows: [
      ["İstanbul", 11274],
      ["Ankara", 4144],
      ["İzmir", 3236],
      ["Bursa", 2096],
      ["Antalya", 1769],
      ["Adana", 1489],
    ],
    answer: ["En çok sipariş", "İstanbul, 11.274"],
  },
  {
    id: "ay",
    question: "2025'te aylık ciro nasıl değişti?",
    sql: "SELECT DATE_TRUNC('month', siparis_tarihi) AS ay,\n       SUM(toplam_tutar) AS ciro\nFROM data\nWHERE YEAR(siparis_tarihi) = 2025\nGROUP BY ay\nORDER BY ay",
    kind: "v",
    unit: "Mn TL",
    rows: [
      ["Oca", 1.82],
      ["Şub", 1.71],
      ["Mar", 1.93],
      ["Nis", 2.1],
      ["May", 2.64],
      ["Haz", 3.04],
      ["Tem", 2.66],
      ["Ağu", 2.83],
      ["Eyl", 2.29],
      ["Eki", 1.97],
      ["Kas", 2.94],
      ["Ara", 2.1],
    ],
    answer: ["2025'in en yüksek ayı", "Haziran, 3,04 Mn TL"],
  },
];

const fmt = (n: number) => n.toLocaleString("tr-TR");

export function AskDemo() {
  const [id, setId] = useState(QUESTIONS[0].id);
  const q = QUESTIONS.find((x) => x.id === id) ?? QUESTIONS[0];
  const max = Math.max(...q.rows.map((r) => r[1]));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Örnek sorular">
        {QUESTIONS.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === id}
            onClick={() => setId(x.id)}
            className={cn(
              "rounded-full border px-4 py-2 text-sm transition-colors",
              x.id === id ? "border-foreground bg-foreground text-background" : "border-border bg-card text-foreground hover:border-foreground/40",
            )}
          >
            {x.question}
          </button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-outbound/30 bg-outbound-soft/30 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-outbound">
            <Bot className="size-4" aria-hidden /> Yapay zekâ SQL yazar
          </p>
          <pre key={q.id} className="overflow-x-auto rounded-xl bg-card px-4 py-3 font-mono text-xs leading-relaxed text-foreground/90 animate-in fade-in duration-300">
            {q.sql}
          </pre>
          <p className="mt-auto text-xs text-muted-foreground">Sorgu çalışmadan önce denetlenir: yalnızca okuma yapan tek bir SELECT geçer.</p>
        </div>

        <div className="flex min-w-0 flex-col gap-4 rounded-2xl border border-local/30 bg-local-soft/30 p-5">
          <p className="flex items-center gap-2 text-sm font-semibold text-local">
            <HardDrive className="size-4" aria-hidden /> Tarayıcın hesaplar
          </p>
          <p className="text-lg leading-snug" aria-live="polite">
            <span className="text-muted-foreground">{q.answer[0]}: </span>
            <b className="font-heading">{q.answer[1]}</b>
          </p>
          {q.kind === "h" ? (
            <div key={q.id} className="flex flex-col gap-1.5" role="img" aria-label={`${q.question} Sonuç çubuk grafiği.`}>
              {q.rows.map(([k, v], i) => (
                <div key={k} className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2 text-xs">
                  <span className="truncate text-muted-foreground">{k}</span>
                  <span className="h-3 rounded-r-md bg-muted/60">
                    <span
                      className={cn("block h-full origin-left rounded-r-md animate-[bar-grow_0.6s_ease-out_both]", i === 0 ? "bg-local" : "bg-local/45")}
                      style={{ width: `${(v / max) * 100}%`, animationDelay: `${i * 60}ms` }}
                    />
                  </span>
                  <span className="text-right font-mono tabular-nums text-foreground/80">{fmt(v)}</span>
                </div>
              ))}
            </div>
          ) : (
            <div key={q.id} className="flex h-40 items-end gap-1 sm:gap-1.5" role="img" aria-label={`${q.question} Sonuç sütun grafiği.`}>
              {q.rows.map(([k, v], i) => (
                <div key={k} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                  <span
                    className={cn("w-full origin-bottom rounded-t-md animate-[col-grow_0.6s_ease-out_both]", v === max ? "bg-local" : "bg-local/45")}
                    style={{ height: `${(v / max) * 100}%`, animationDelay: `${i * 40}ms` }}
                    title={`${k}: ${fmt(v)} ${q.unit}`}
                  />
                  <span className="text-[10px] text-muted-foreground">{k}</span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-auto text-xs text-muted-foreground">Birim: {q.unit}. Sayıyı model değil, cihazındaki veritabanı (DuckDB) bulur.</p>
        </div>
      </div>
    </div>
  );
}
