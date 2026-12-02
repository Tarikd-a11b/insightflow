"use client";

import { BarChart3, FileSpreadsheet, MessageSquareText, Table2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/*
 * Kaydırmayla ilerleyen hikâye: dağınık veri → tablo → Türkçe soru + SQL → grafik.
 * Bölüm uzun (adım başına bir ekran); sahne yapışkan kalır, adımı kaydırma ilerlemesi seçer.
 * Hücreler tek bir öğe kümesidir; her adımda yalnızca konumları ve görünüşleri değişir (CSS geçişiyle).
 * Değerler tanıtım amaçlı örnektir.
 */

const STEPS = [
  { icon: FileSpreadsheet, title: "Dağınık veriler", body: "Excel, CSV ya da Parquet. Dosyanı bırakman yeterli." },
  { icon: Table2, title: "Düzenli bir tablo", body: "InsightFlow dosyanı saniyeler içinde okunur bir tabloya çevirir." },
  { icon: MessageSquareText, title: "Türkçe sor", body: "Yapay zekâ sorunu SQL'e çevirir. Verin cihazından çıkmaz." },
  { icon: BarChart3, title: "Grafik hazır", body: "Cevap, grafiği ve tek cümlelik özetiyle gelir." },
] as const;

const HEAD = ["Kategori", "Şehir", "Adet", "Ciro (₺)"];
const ROWS: [string, string, string, number][] = [
  ["Giyim", "İzmir", "312", 64200],
  ["Elektronik", "İstanbul", "128", 293400],
  ["Spor", "Ankara", "205", 55100],
  ["Ev & Yaşam", "Bursa", "176", 59300],
  ["Kozmetik", "Antalya", "241", 23500],
];
const fmt = (n: number) => n.toLocaleString("tr-TR");

/* Sahne geometrisi (yüzde). */
const COL_X = [4, 28, 52, 76];
const COL_W = 21;
const ROW_Y = (r: number) => 25 + r * 11; // r=0 başlık
const CELL_H = 8.5;
const BASE = 82; // grafik taban çizgisi
const BAR_MAX = 50;
const MAX = Math.max(...ROWS.map((r) => r[3]));
const ORDER = [...ROWS.keys()].sort((a, b) => ROWS[b][3] - ROWS[a][3]); // ciroya göre sıra
const SLOT = (i: number) => 5 + i * 18.6;

type Box = { x: number; y: number; w: number; h: number; rot: number; opacity: number };

/** Dağınık adım: 6×4 yuvalı gevşek ızgara, hücreler yuvalara karışık sırayla, hafif sapma ve eğimle. */
function scattered(i: number): Box {
  const slot = (i * 7) % 24;
  const col = slot % 6;
  const row = Math.floor(slot / 6);
  const jx = ((i * 37) % 7) - 3;
  const jy = ((i * 53) % 9) - 4;
  return { x: 2 + col * 16 + jx, y: 8 + row * 22 + jy, w: 14, h: CELL_H, rot: ((i * 29) % 26) - 13, opacity: 1 };
}

/** Hücre kutusu: r=0 başlık satırı, c sütun. */
function boxFor(step: number, r: number, c: number, i: number): Box {
  if (step === 0) return scattered(i);
  const grid: Box = { x: COL_X[c], y: ROW_Y(r), w: COL_W, h: CELL_H, rot: 0, opacity: 1 };
  if (step === 1) return grid;
  if (step === 2) return { ...grid, opacity: c === 0 || c === 3 ? 1 : 0.3 };
  // grafik
  if (r === 0) return { ...grid, opacity: 0 };
  const slot = ORDER.indexOf(r - 1);
  const h = (ROWS[r - 1][3] / MAX) * BAR_MAX;
  if (c === 0) return { x: SLOT(slot), y: BASE + 1.5, w: 17, h: CELL_H, rot: 0, opacity: 1 };
  if (c === 3) return { x: SLOT(slot), y: BASE - h - CELL_H - 1, w: 17, h: CELL_H, rot: 0, opacity: 1 };
  return { ...grid, opacity: 0 };
}

export function Story() {
  const sectionRef = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const rect = el.getBoundingClientRect();
      const span = rect.height - window.innerHeight;
      const p = span > 0 ? Math.min(1, Math.max(0, -rect.top / span)) : 0;
      setStep(Math.min(STEPS.length - 1, Math.floor(p * STEPS.length)));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  const goTo = (i: number) => {
    const el = sectionRef.current;
    if (!el) return;
    const span = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: el.offsetTop + (span * (i + 0.5)) / STEPS.length, behavior: "smooth" });
  };

  const cells: { r: number; c: number; text: string }[] = [
    ...HEAD.map((t, c) => ({ r: 0, c, text: t })),
    ...ROWS.flatMap((row, ri) => row.map((v, c) => ({ r: ri + 1, c, text: typeof v === "number" ? fmt(v) : v }))),
  ];

  return (
    <section ref={sectionRef} id="nasil" aria-label="InsightFlow nasıl çalışır" className="relative h-[400svh]">
      <div className="sticky top-14 flex h-[calc(100svh-3.5rem)] items-center overflow-hidden">
        <div className="mx-auto grid w-full max-w-6xl items-center gap-6 px-4 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-12">
          {/* Adımlar */}
          <ol className="flex flex-col gap-1 lg:gap-2">
            {STEPS.map((s, i) => {
              const active = i === step;
              return (
                <li key={s.title} className={cn(!active && "hidden lg:block")}>
                  <button
                    type="button"
                    onClick={() => goTo(i)}
                    aria-current={active ? "step" : undefined}
                    className={cn(
                      "flex w-full items-start gap-3 rounded-2xl p-3 text-left transition-all duration-500 lg:p-4",
                      active ? "bg-card shadow-lg ring-1 ring-border" : "opacity-45 hover:opacity-80",
                    )}
                  >
                    <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl transition-colors", active ? "bg-local text-white" : "bg-muted text-muted-foreground")}>
                      <s.icon className="size-5" aria-hidden />
                    </span>
                    <span className="flex flex-col gap-1">
                      <span className="font-heading text-xl font-bold tracking-tight sm:text-2xl">{s.title}</span>
                      <span className={cn("text-sm text-muted-foreground transition-all duration-500 lg:text-base", active ? "max-h-20 opacity-100" : "max-h-0 overflow-hidden opacity-0 lg:max-h-20")}>
                        {s.body}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
            <li className="mt-3 flex gap-1.5 px-3 lg:hidden" aria-hidden>
              {STEPS.map((s, i) => (
                <span key={s.title} className={cn("h-1 flex-1 rounded-full transition-colors", i <= step ? "bg-local" : "bg-muted")} />
              ))}
            </li>
          </ol>

          {/* Sahne */}
          <div
            className="story-stage relative aspect-[16/12] w-full overflow-hidden rounded-3xl border border-border/70 bg-card/70 shadow-2xl backdrop-blur-md sm:aspect-[16/11]"
            style={{ containerType: "inline-size" }}
            role="img"
            aria-label={`${STEPS[step].title}: ${STEPS[step].body}`}
          >
            {/* Dosya rozetleri (yalnızca dağınık adımda) */}
            {[
              ["satislar.xlsx", 60, 2],
              ["musteriler.csv", 4, 88],
            ].map(([name, x, y], i) => (
              <span
                key={name as string}
                className={cn(
                  "absolute inline-flex items-center gap-1.5 rounded-lg border border-local/40 bg-local-soft px-2.5 py-1.5 font-mono font-semibold text-local shadow-md transition-all duration-700",
                  step === 0 ? "scale-100 opacity-100" : "scale-75 opacity-0",
                )}
                style={{ left: `${x}%`, top: `${y}%`, fontSize: "clamp(9px, 2cqw, 14px)", transitionDelay: `${i * 80}ms` }}
              >
                <FileSpreadsheet className="size-[1.2em]" aria-hidden />
                {name}
              </span>
            ))}

            {/* Soru + SQL */}
            <div
              className={cn(
                "absolute inset-x-[4%] top-[4%] flex flex-col gap-1 rounded-xl border bg-background/90 px-[2.5%] py-[1.8%] transition-all duration-700",
                step >= 2 ? "translate-y-0 opacity-100" : "-translate-y-4 opacity-0",
                step === 3 ? "border-local/40" : "border-outbound/40",
              )}
              style={{ fontSize: "clamp(9px, 2.1cqw, 15px)" }}
            >
              <p className="flex items-center gap-2 font-semibold">
                <MessageSquareText className="size-[1.1em] shrink-0 text-outbound" aria-hidden />
                {step === 3 ? (
                  <span>
                    En çok ciro: <span className="text-local">Elektronik, 293.400 ₺</span>
                  </span>
                ) : (
                  "Hangi kategori en çok ciro yaptı?"
                )}
              </p>
              <code className={cn("truncate font-mono text-outbound transition-opacity duration-500", step === 2 ? "opacity-100" : "opacity-60")} style={{ fontSize: "0.85em" }}>
                SELECT kategori, SUM(ciro) FROM satislar GROUP BY kategori ORDER BY 2 DESC
              </code>
            </div>

            {/* Grafik sütunları */}
            {ORDER.map((ri, slot) => {
              const h = (ROWS[ri][3] / MAX) * BAR_MAX;
              return (
                <span
                  key={ri}
                  aria-hidden
                  className={cn(
                    "absolute origin-bottom rounded-t-lg transition-transform duration-700 ease-out",
                    slot === 0 ? "bg-local" : "bg-local/45",
                    step === 3 ? "scale-y-100" : "scale-y-0",
                  )}
                  style={{ left: `${SLOT(slot) + 2}%`, width: "13%", top: `${BASE - h}%`, height: `${h}%`, transitionDelay: step === 3 ? `${250 + slot * 90}ms` : "0ms" }}
                />
              );
            })}
            <span
              aria-hidden
              className={cn("absolute left-[4%] right-[4%] h-px bg-border transition-opacity duration-500", step === 3 ? "opacity-100" : "opacity-0")}
              style={{ top: `${BASE}%` }}
            />

            {/* Hücreler */}
            {cells.map(({ r, c, text }, i) => {
              const b = boxFor(step, r, c, i);
              const header = r === 0;
              const highlighted = step === 2 && (c === 0 || c === 3);
              return (
                <span
                  key={`${r}-${c}`}
                  aria-hidden
                  className={cn(
                    "absolute flex items-center truncate border px-[1.2%] transition-all duration-[900ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
                    step === 0 ? "justify-center rounded-full border-border bg-card shadow-md" : "rounded-md",
                    step > 0 && header && "border-transparent bg-muted font-semibold text-foreground",
                    step > 0 && !header && "border-border/60 bg-card",
                    highlighted && "border-outbound/40 bg-outbound-soft text-outbound",
                    step === 3 && "justify-center border-transparent bg-transparent",
                    step === 3 && c === 3 && "font-mono font-semibold text-foreground",
                    step === 3 && c === 0 && "text-muted-foreground",
                    c === 3 && step > 0 && step < 3 && "justify-end font-mono",
                  )}
                  style={{
                    left: `${b.x}%`,
                    top: `${b.y}%`,
                    width: `${b.w}%`,
                    height: `${b.h}%`,
                    opacity: b.opacity,
                    transform: `rotate(${b.rot}deg)`,
                    fontSize: "clamp(8px, 1.9cqw, 14px)",
                    transitionDelay: `${(i % 12) * 25}ms`,
                  }}
                >
                  {text}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
