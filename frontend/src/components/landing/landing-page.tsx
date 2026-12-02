import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  Compass,
  Cpu,
  Eye,
  GitMerge,
  HardDrive,
  HeartPulse,
  LayoutDashboard,
  MessageSquareText,
  Reply,
  ShieldCheck,
  TrendingDown,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { DEMO_DATASETS, DEMO_TOTAL_ROWS } from "@/lib/demo";
import { formatInt } from "@/lib/format";
import { Riddle, WhatLeaves } from "./interactive";
import { LandingHeader } from "./landing-header";
import { LiveDemo } from "./live-demo";
import { CountUp, Reveal } from "./motion";

/*
 * Tanıtım sayfası. Sayfadaki her sayı ölçümden gelir:
 *  - doğruluk: docs/eval/*.json (30.11.2026, 36 soru, referans SQL ile otomatik karşılaştırma)
 *  - performans: docs/benchmark (i7-1165G7, 16 GB)
 *  - güvenlik: backend/tests/test_validator.py (47 saldırı + 18 gerçekçi sorgu)
 * Bir sonuç değişirse README ile birlikte burası da güncellenmeli.
 */

const EVAL = [
  { label: "Yalnızca şema", total: 27, glossary: 1 },
  { label: "+ onaylı örnek değerler", total: 27, glossary: 1 },
  { label: "+ örnek değerler + sözlük", total: 34, glossary: 8, highlight: true },
];

export function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground selection:bg-outbound/20">
      <LandingHeader />
      <main>
        <Hero />
        <Section id="fark" eyebrow="Fark" title="Aynı dosya, aynı soru. Dışarı çıkan ne?">
          <WhatLeaves />
        </Section>
        <Section id="sozluk" eyebrow="Bilmece" title="Bir soru, iki cevap" tone="panel">
          <Riddle />
        </Section>
        <HowItWorks />
        <Results />
        <Features />
        <Closing />
      </main>
    </div>
  );
}

/* ---------- Ortak ---------- */

function Section({ id, eyebrow, title, tone = "plain", children }: { id: string; eyebrow: string; title: string; tone?: "plain" | "panel"; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-baslik`} className={`scroll-mt-14 ${tone === "panel" ? "border-y border-border/60 bg-panel/60" : ""}`}>
      <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-20 sm:px-6 sm:py-28">
        <Reveal className="flex flex-col items-center gap-3 text-center">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-outbound">{eyebrow}</p>
          <h2 id={`${id}-baslik`} className="max-w-3xl font-heading text-3xl font-bold tracking-tight text-balance sm:text-5xl">
            {title}
          </h2>
        </Reveal>
        <Reveal delay={120}>{children}</Reveal>
      </div>
    </section>
  );
}

function PrimaryCta({ size = "md" }: { size?: "md" | "lg" }) {
  return (
    <Link
      href="/uygulama"
      className={`group inline-flex items-center gap-2 rounded-xl bg-primary font-semibold text-primary-foreground shadow-md transition-transform hover:scale-[1.03] active:scale-95 ${
        size === "lg" ? "px-7 py-3.5 text-base" : "px-5 py-2.5 text-sm"
      }`}
    >
      Uygulamayı aç
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

/* ---------- Karşılama ---------- */

function Hero() {
  return (
    <section id="ust" className="relative">
      <div className="ambient-glow ambient-glow-indigo -top-24 left-1/3 size-96 opacity-30 sm:size-[40rem]" aria-hidden />
      <div className="relative mx-auto grid min-h-[calc(100svh-3.5rem)] max-w-6xl content-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:items-center">
        <div className="flex min-w-0 flex-col gap-6">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-outbound">MIS443 · APPLIED AI IN BUSINESS</p>
          <h1 className="font-heading text-[2.6rem] leading-[1.05] font-bold tracking-tight sm:text-6xl lg:text-[3.35rem] xl:text-[3.6rem]">
            Verine Türkçe sor.
            <br />
            <span className="text-local">Verin cihazında kalsın.</span>
          </h1>
          <p className="max-w-md text-lg leading-relaxed text-muted-foreground">
            Yapay zekâ verini görmez. Yalnızca sütun adlarını görür ve <b className="text-foreground">hesap yapmaz, SQL yazar</b>.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <PrimaryCta />
            <a href="#fark" className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-muted">
              Farkı gör
            </a>
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">
            {DEMO_DATASETS.length} hazır veri seti · {formatInt(DEMO_TOTAL_ROWS)} satır · kayıt ve kurulum yok
          </p>
        </div>
        <LiveDemo />
      </div>
      <a href="#fark" aria-label="Aşağı kaydır" className="absolute bottom-4 left-1/2 hidden -translate-x-1/2 text-muted-foreground hover:text-foreground sm:block">
        <ChevronDown className="size-6 animate-bounce" aria-hidden />
      </a>
    </section>
  );
}

/* ---------- Nasıl çalışır: dört adım ---------- */

function HowItWorks() {
  const steps = [
    { icon: MessageSquareText, tone: "local", title: "Sorarsın", body: "Türkçe, kendi kelimelerinle." },
    { icon: Cpu, tone: "outbound", title: "Model SQL yazar", body: "Yalnızca sütun adlarını görür." },
    { icon: ShieldCheck, tone: "plain", title: "Sorgu denetlenir", body: "Tek SELECT dışında her şey reddedilir." },
    { icon: HardDrive, tone: "local", title: "Cihazında hesaplanır", body: "Sayıyı model değil, veritabanı bulur." },
  ] as const;
  return (
    <section id="nasil" aria-labelledby="nasil-baslik" className="scroll-mt-14">
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-20 sm:px-6 sm:py-28">
        <Reveal className="flex flex-col items-center gap-3 text-center">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-outbound">Nasıl çalışır</p>
          <h2 id="nasil-baslik" className="max-w-3xl font-heading text-3xl font-bold tracking-tight text-balance sm:text-5xl">
            Dili model anlar, <span className="text-local">hesabı veritabanı yapar</span>
          </h2>
        </Reveal>
        <div className="relative">
          <div className="absolute top-7 right-[12%] left-[12%] hidden h-px overflow-hidden bg-border lg:block" aria-hidden>
            <span className="absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-outbound to-transparent animate-[flow-line_3.2s_linear_infinite]" />
          </div>
          <ol className="relative grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {steps.map((s, i) => (
              <li key={s.title}>
                <Reveal delay={i * 120} className="flex flex-col items-center gap-3 text-center">
                  <span
                    className={`grid size-14 place-items-center rounded-2xl border shadow-sm ${
                      s.tone === "local"
                        ? "border-local/30 bg-local-soft text-local"
                        : s.tone === "outbound"
                          ? "border-outbound/30 bg-outbound-soft text-outbound"
                          : "border-border bg-card text-foreground"
                    }`}
                  >
                    <s.icon className="size-6" aria-hidden />
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">0{i + 1}</span>
                  <h3 className="font-heading text-lg font-semibold">{s.title}</h3>
                  <p className="max-w-[14rem] text-sm text-muted-foreground">{s.body}</p>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

/* ---------- Sonuçlar ---------- */

function Results() {
  return (
    <section id="sonuclar" aria-labelledby="sonuclar-baslik" className="scroll-mt-14 border-y border-border/60 bg-panel/60">
      <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-20 sm:px-6 sm:py-28">
        <Reveal className="flex flex-col items-center gap-3 text-center">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-outbound">Sonuçlar</p>
          <h2 id="sonuclar-baslik" className="font-heading text-3xl font-bold tracking-tight sm:text-5xl">
            İddia değil, ölçüm
          </h2>
        </Reveal>

        <div className="grid grid-cols-2 gap-x-4 gap-y-10 lg:grid-cols-4">
          <BigStat delay={0} value={<CountUp to={0} />} label="veri satırı modele gitti" tone="local" />
          <BigStat
            delay={100}
            value={
              <>
                <CountUp to={34} />
                <span className="text-muted-foreground/60">/36</span>
              </>
            }
            label="soruda doğru sonuç"
          />
          <BigStat
            delay={200}
            value={
              <>
                <CountUp to={47} />
                <span className="text-muted-foreground/60">/47</span>
              </>
            }
            label="saldırı sorgusu reddedildi"
          />
          <BigStat
            delay={300}
            value={
              <>
                ~0,5<span className="text-3xl sm:text-4xl"> sn</span>
              </>
            }
            label="5 milyon satırda bir sorgu, tarayıcıda"
          />
        </div>

        <Reveal>
          <details className="group mx-auto w-full max-w-4xl rounded-2xl border border-border/70 bg-card/70 shadow-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
              Ölçüm ayrıntıları ve sınırlar
              <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="grid gap-8 border-t border-border/60 px-5 py-6 md:grid-cols-2">
              <div className="flex flex-col gap-5">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  36 sorunun her biri için elle yazılmış bir referans SQL var; modelin cevabı gerçek veride çalıştırılıp referansla karşılaştırıldı. Gemini, 30 Kasım 2026.
                </p>
                <Bars caption="Tüm sorular" max={36} rows={EVAL.map((e) => ({ label: e.label, value: e.total, highlight: e.highlight }))} />
                <Bars caption="Şirkete özgü terim içeren sorular" max={9} rows={EVAL.map((e) => ({ label: e.label, value: e.glossary, highlight: e.highlight }))} />
              </div>
              <div className="flex flex-col gap-4 text-sm">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
                  <dt className="text-muted-foreground">1 Mn satır</dt>
                  <dd className="font-mono tabular-nums">59–137 ms / sorgu</dd>
                  <dt className="text-muted-foreground">5 Mn satır</dt>
                  <dd className="font-mono tabular-nums">252–510 ms / sorgu</dd>
                  <dt className="text-muted-foreground">Testler</dt>
                  <dd className="font-mono tabular-nums">155 backend · 144 birim · 29 uçtan uca</dd>
                </dl>
                <ul className="flex flex-col gap-2 text-xs leading-relaxed text-muted-foreground">
                  <li>· Tek model ailesi, yapılandırma başına tek koşu; cevaplar koşudan koşuya değişebilir.</li>
                  <li>· Sorular sentetik demo verisinde, tek anlamlı yazıldı.</li>
                  <li>· Kalan iki hata gerçek model hatası; SQL görünür olduğu için denetlenebilir.</li>
                  <li>· Sunucu ücretsiz katmanda: uzun aradan sonra ilk soru 20–50 sn sürebilir.</li>
                </ul>
              </div>
            </div>
          </details>
        </Reveal>
      </div>
    </section>
  );
}

function BigStat({ value, label, tone, delay }: { value: ReactNode; label: string; tone?: "local"; delay: number }) {
  return (
    <Reveal delay={delay} className="flex flex-col items-center gap-2 text-center">
      <span className={`font-heading text-5xl font-bold tracking-tight sm:text-6xl ${tone === "local" ? "text-local" : "text-foreground"}`}>{value}</span>
      <span className="max-w-[12rem] text-sm text-muted-foreground">{label}</span>
    </Reveal>
  );
}

function Bars({ caption, max, rows }: { caption: string; max: number; rows: { label: string; value: number; highlight?: boolean }[] }) {
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-xs font-semibold text-foreground">{caption}</figcaption>
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-xs">
          <span className={`truncate ${r.highlight ? "font-semibold text-foreground" : "text-muted-foreground"}`} title={r.label}>
            {r.label}
          </span>
          <span className="h-2 rounded-full bg-muted" aria-hidden>
            <span className={`block h-full rounded-full ${r.highlight ? "bg-outbound" : "bg-outbound/45"}`} style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
          <span className={`font-mono tabular-nums ${r.highlight ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
            {r.value}/{max}
          </span>
        </div>
      ))}
    </figure>
  );
}

/* ---------- Özellikler: kayan şerit ---------- */

const FEATURES = [
  { icon: MessageSquareText, label: "Türkçe soru" },
  { icon: Reply, label: "Takip soruları" },
  { icon: TrendingDown, label: "Neden değişti?" },
  { icon: GitMerge, label: "Birden çok tablo" },
  { icon: HeartPulse, label: "Veri sağlığı" },
  { icon: Compass, label: "Otomatik keşif" },
  { icon: BookOpen, label: "İş terimleri sözlüğü" },
  { icon: LayoutDashboard, label: "Pano ve PDF rapor" },
  { icon: Eye, label: "Modele ne gitti?" },
];

function Features() {
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center gap-3 pr-3" aria-hidden={hidden || undefined}>
      {FEATURES.map((f) => (
        <li key={f.label} className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-border/70 bg-card px-4 py-2.5 text-sm font-medium shadow-sm">
          <f.icon className="size-4 text-outbound" aria-hidden />
          {f.label}
        </li>
      ))}
    </ul>
  );
  return (
    <section id="ozellikler" aria-labelledby="ozellikler-baslik" className="scroll-mt-14 py-20 sm:py-24">
      <Reveal className="mx-auto mb-10 flex max-w-6xl flex-col items-center gap-3 px-4 text-center">
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-outbound">Neler yapılır</p>
        <h2 id="ozellikler-baslik" className="font-heading text-3xl font-bold tracking-tight sm:text-5xl">
          Analistin günlük işleri, tarayıcıda
        </h2>
      </Reveal>
      <div className="group flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]">
        <div className="flex animate-[marquee_40s_linear_infinite] group-hover:[animation-play-state:paused]">
          {row(false)}
          {row(true)}
        </div>
      </div>
    </section>
  );
}

/* ---------- Kapanış ---------- */

function Closing() {
  return (
    <section aria-labelledby="kapanis-baslik" className="relative overflow-hidden border-t border-border/60 bg-panel/60">
      <div className="ambient-glow ambient-glow-emerald -bottom-40 left-1/2 size-[36rem] -translate-x-1/2 opacity-40" aria-hidden />
      <div className="relative mx-auto flex max-w-6xl flex-col items-center gap-6 px-4 py-24 text-center sm:px-6">
        <h2 id="kapanis-baslik" className="font-heading text-4xl font-bold tracking-tight text-balance sm:text-6xl">
          Bir soru sor, <span className="text-local">kendin gör.</span>
        </h2>
        <p className="max-w-md text-muted-foreground">Hazır veri setleriyle ya da kendi dosyanla. Dosyan cihazından çıkmaz.</p>
        <PrimaryCta size="lg" />
        <dl className="mt-10 grid w-full max-w-3xl gap-4 border-t border-border/60 pt-6 text-left text-xs text-muted-foreground sm:grid-cols-3">
          <div>
            <dt className="font-mono uppercase tracking-wider">Proje</dt>
            <dd className="mt-1 text-foreground/85">MIS443 Applied AI in Business</dd>
          </div>
          <div>
            <dt className="font-mono uppercase tracking-wider">Hazırlayan</dt>
            <dd className="mt-1 text-foreground/85">Bilal Tarık Demir · İzmir Bakırçay Üniversitesi, YBS</dd>
          </div>
          <div>
            <dt className="font-mono uppercase tracking-wider">Kaynak kod</dt>
            <dd className="mt-1">
              <a href="https://github.com/Tarikd-a11b/insightflow" className="text-foreground/85 underline underline-offset-2 hover:text-local">
                github.com/Tarikd-a11b/insightflow
              </a>
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
