"use client";

import { Cpu, HardDrive, Server } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Lane = "cihaz" | "sunucu" | "model";

const LANES: { id: Lane; label: string; sub: string; icon: typeof Cpu; tone: string }[] = [
  { id: "cihaz", label: "Cihazın", sub: "tarayıcı · DuckDB-WASM", icon: HardDrive, tone: "text-local" },
  { id: "sunucu", label: "Sunucu", sub: "durumsuz · doğrulayıcı", icon: Server, tone: "text-foreground" },
  { id: "model", label: "Model", sub: "Gemini", icon: Cpu, tone: "text-outbound" },
];

const STEPS: { lane: Lane; node: string; title: string; body: string; detail: string }[] = [
  {
    lane: "cihaz",
    node: "Dosya → DuckDB",
    title: "Dosya tarayıcında açılır",
    body: "CSV, Excel ya da Parquet dosyası tarayıcıdaki DuckDB motoruna yüklenir. Hiçbir sunucuya yüklenmez.",
    detail: "Ardından motor dış erişime kilitlenir (enable_external_access = false). Kilit doğrulanmadan veri seti açılmaz.",
  },
  {
    lane: "cihaz",
    node: "Şema + soru",
    title: "Modele yalnızca şema gider",
    body: "Sütun adları, tipleri ve Türkçe soru gönderilir. Tek bir veri satırı bile gitmez.",
    detail: "İstersen az kategorili sütunların değerlerini onayınla paylaşırsın. Soruda geçen sözlük terimlerinin tanımı da eklenir.",
  },
  {
    lane: "model",
    node: "SQL + açıklama",
    title: "Model hesap yapmaz, SQL yazar",
    body: "Gemini yapılandırılmış bir yanıt döndürür: tek bir SELECT sorgusu, ne yaptığını anlatan cümle ve grafik türü.",
    detail: "Cevaptaki sayıları model üretmez, veritabanı hesaplar. Bu yüzden dil modelinin sayı uydurma riski bu adımda yok.",
  },
  {
    lane: "sunucu",
    node: "Doğrulayıcı",
    title: "Her sorgu doğrulanır",
    body: "SQL ağaca çevrilir. Yalnızca tek bir SELECT kabul edilir; tablo ve fonksiyon izin listesi uygulanır, LIMIT eklenir.",
    detail: "Reddedilen sorgunun nedeni modele geri beslenir, en fazla 3 tur. Test setindeki 47 saldırı sorgusunun hepsi reddediliyor.",
  },
  {
    lane: "cihaz",
    node: "Tarayıcıda çalıştır",
    title: "Sorgu senin cihazında çalışır",
    body: "Onaylanan SQL tarayıcıdaki motorda çalışır, sonuç tablosu cihazında kalır.",
    detail: "Hata olursa mesajdaki veri değerleri maskelenir ve yalnızca hatanın biçimiyle onarım istenir, en fazla 3 kez.",
  },
  {
    lane: "cihaz",
    node: "Grafik + kanıt",
    title: "Cevap: grafik, cümle ve kanıt",
    body: "Sonuca uygun grafik çizilir. Üstte, model kullanmadan sonuçtan kurulan bir cevap cümlesi yer alır.",
    detail: "SQL her zaman görünür. “Modele ne gitti?” paneli sunucuya giden her isteğin gövdesini birebir gösterir.",
  },
];

/**
 * Yapışkan şema + kaydırılan adımlar. Geniş ekranda şema sağda sabit kalır ve okunan adımın kutusu yanar;
 * dar ekranda her adım kendi kulvar etiketiyle tek sütunda akar.
 */
export function HowItWorks() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.step));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    for (const el of refs.current) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
      <ol className="flex flex-col gap-6 lg:gap-[28vh] lg:py-[12vh]">
        {STEPS.map((s, i) => {
          const lane = LANES.find((l) => l.id === s.lane)!;
          return (
            <li
              key={s.title}
              ref={(el) => {
                refs.current[i] = el;
              }}
              data-step={i}
              className={cn(
                "flex flex-col gap-2 rounded-2xl border bg-card/70 p-5 transition-all duration-300",
                active === i ? "border-foreground/25 shadow-md lg:opacity-100" : "border-border/70 lg:opacity-55",
              )}
            >
              <div className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
                <span className="grid size-6 place-items-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground">{i + 1}</span>
                <lane.icon className={cn("size-3.5", lane.tone)} aria-hidden />
                <span className={lane.tone}>{lane.label}</span>
              </div>
              <h3 className="font-heading text-lg font-semibold text-foreground">{s.title}</h3>
              <p className="text-sm leading-relaxed text-foreground/85">{s.body}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{s.detail}</p>
            </li>
          );
        })}
      </ol>

      <div className="hidden lg:block">
        <div className="sticky top-24">
          <FlowDiagram active={active} />
        </div>
      </div>
    </div>
  );
}

function FlowDiagram({ active }: { active: number }) {
  return (
    <figure aria-label="Veri akışı şeması: hangi bilgi nerede" className="rounded-3xl border border-border/70 bg-card/70 p-5 shadow-sm backdrop-blur-md">
      <div className="grid grid-cols-3 gap-3">
        {LANES.map((lane) => (
          <div
            key={lane.id}
            className={cn(
              "flex flex-col gap-2 rounded-2xl border border-dashed p-3",
              lane.id === "cihaz" ? "border-local/40 bg-local-soft/40" : lane.id === "model" ? "border-outbound/40 bg-outbound-soft/40" : "border-border bg-panel/60",
            )}
          >
            <div className="flex items-center gap-1.5">
              <lane.icon className={cn("size-4", lane.tone)} aria-hidden />
              <span className={cn("font-heading text-sm font-semibold", lane.tone)}>{lane.label}</span>
            </div>
            <span className="font-mono text-[10px] text-muted-foreground">{lane.sub}</span>
            <div className="mt-1 flex flex-col gap-2">
              {STEPS.map((s, i) =>
                s.lane === lane.id ? (
                  <div
                    key={s.node}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border bg-card px-2.5 py-2 text-xs transition-all duration-300",
                      i === active ? "border-foreground/40 font-semibold text-foreground shadow-md ring-2 ring-ring/30" : "border-border/70 text-muted-foreground opacity-60",
                    )}
                  >
                    <span className={cn("grid size-5 shrink-0 place-items-center rounded-full font-mono text-[10px]", i === active ? "bg-primary text-primary-foreground" : "bg-muted")}>{i + 1}</span>
                    {s.node}
                  </div>
                ) : null,
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Cihaz sınırını geçen tek şey: ne gidiyor, ne gitmiyor. */}
      <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-local/30 bg-local-soft/40 p-3">
          <p className="font-semibold text-local">Cihazında kalır</p>
          <p className="mt-1 text-muted-foreground">Dosya, bütün satırlar, sorgu sonuçları</p>
        </div>
        <div className="rounded-xl border border-outbound/30 bg-outbound-soft/40 p-3">
          <p className="font-semibold text-outbound">Modele gider</p>
          <p className="mt-1 text-muted-foreground">Sütun adı ve tipi, soru; onaylarsan örnek değerler ve ilgili sözlük tanımı</p>
        </div>
      </div>
      <figcaption className="mt-3 text-center font-mono text-[10px] text-muted-foreground">Adım {active + 1} / {STEPS.length}</figcaption>
    </figure>
  );
}
