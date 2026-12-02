import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { DEMO_DATASETS } from "@/lib/demo";
import { AskDemo } from "./ask-demo";
import { Riddle } from "./interactive";
import { LandingHeader } from "./landing-header";
import { CountUp, Reveal } from "./motion";
import { Redaction } from "./redaction";

/*
 * Tanıtım sayfası: dört durak. Ne gizli kalır → nasıl cevap gelir → neden sözlük → ölçüm.
 * Sayfadaki her sayı ölçümden gelir:
 *  - doğruluk: docs/eval/*.json (30.11.2026, 36 soru, referans SQL ile otomatik karşılaştırma)
 *  - güvenlik: backend/tests/test_validator.py (47 saldırı sorgusu)
 *  - örnek cevaplar: eticaret_satis.parquet üzerinde DuckDB (ask-demo.tsx)
 * Bir sonuç değişirse README ile birlikte burası da güncellenmeli.
 */

const REPO = "https://github.com/Tarikd-a11b/insightflow";

export function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground selection:bg-outbound/20">
      <LandingHeader />
      <main>
        <Hero />
        <Section id="sor" title={<>Dili yapay zekâ anlar, <span className="text-local">hesabı tarayıcın yapar.</span></>} tone="panel">
          <AskDemo />
        </Section>
        <Section id="bilmece" title="Aynı soru, iki cevap. Hangisi doğru?">
          <Riddle />
        </Section>
        <Results />
        <Closing />
      </main>
    </div>
  );
}

function Section({ id, title, tone = "plain", children }: { id: string; title: ReactNode; tone?: "plain" | "panel"; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-baslik`} className={`scroll-mt-14 ${tone === "panel" ? "border-y border-border/60 bg-panel/60" : ""}`}>
      <div className="mx-auto flex max-w-5xl flex-col gap-10 px-4 py-20 sm:px-6 sm:py-24">
        <Reveal>
          <h2 id={`${id}-baslik`} className="mx-auto max-w-3xl text-center font-heading text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            {title}
          </h2>
        </Reveal>
        <Reveal delay={100}>{children}</Reveal>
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

function Hero() {
  return (
    <section id="ust" className="relative">
      <div className="mx-auto grid min-h-[calc(100svh-3.5rem)] max-w-6xl content-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-12">
        <div className="flex min-w-0 flex-col gap-6">
          <p lang="en" className="font-mono text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">MIS443 · Applied AI in Business</p>
          <h1 className="font-heading text-[2.6rem] leading-[1.04] font-bold tracking-tight sm:text-6xl lg:text-[3.4rem] xl:text-[3.7rem]">
            Verine Türkçe sor.
            <br />
            <span className="text-local">Verin cihazında kalsın.</span>
          </h1>
          <p className="max-w-md text-lg leading-relaxed text-muted-foreground">
            Yapay zekâ yalnızca sütun adlarını görür ve SQL yazar. Hesabı senin tarayıcın yapar.
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <PrimaryCta />
            <span className="text-sm text-muted-foreground">Kayıt yok · {DEMO_DATASETS.length} hazır veri seti</span>
          </div>
        </div>
        <Redaction />
      </div>
    </section>
  );
}

function Results() {
  const stats: { value: ReactNode; label: string; tone?: "local" }[] = [
    { value: <CountUp to={0} />, label: "veri satırı modele gitti", tone: "local" },
    {
      value: (
        <>
          <CountUp to={34} />
          <span className="text-muted-foreground/50">/36</span>
        </>
      ),
      label: "soruda doğru sonuç",
    },
    {
      value: (
        <>
          <CountUp to={47} />
          <span className="text-muted-foreground/50">/47</span>
        </>
      ),
      label: "saldırı sorgusu reddedildi",
    },
  ];
  return (
    <section id="sonuclar" aria-labelledby="sonuclar-baslik" className="scroll-mt-14 border-y border-border/60 bg-panel/60">
      <div className="mx-auto flex max-w-5xl flex-col gap-12 px-4 py-20 sm:px-6 sm:py-24">
        <h2 id="sonuclar-baslik" className="sr-only">
          Ölçüm sonuçları
        </h2>
        <dl className="grid gap-10 sm:grid-cols-3">
          {stats.map((s, i) => (
            <Reveal key={s.label} delay={i * 100} className="flex flex-col items-center gap-2 text-center">
              <dt className="order-2 text-sm text-muted-foreground">{s.label}</dt>
              <dd className={`order-1 font-heading text-6xl font-bold tracking-tight sm:text-7xl ${s.tone === "local" ? "text-local" : ""}`}>{s.value}</dd>
            </Reveal>
          ))}
        </dl>
        <p className="mx-auto max-w-2xl text-center text-xs leading-relaxed text-muted-foreground">
          36 sorunun her biri, elle yazılmış bir referans sorgunun sonucuyla otomatik karşılaştırıldı (Gemini, 30.11.2026). Yöntem, sınırlar ve testler{" "}
          <a href={REPO} className="underline underline-offset-2 hover:text-foreground">
            GitHub&apos;da
          </a>
          .
        </p>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section aria-labelledby="kapanis-baslik">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-4 py-24 text-center sm:px-6">
        <h2 id="kapanis-baslik" className="font-heading text-4xl font-bold tracking-tight text-balance sm:text-6xl">
          Bir soru sor, <span className="text-local">kendin gör.</span>
        </h2>
        <p className="max-w-md text-muted-foreground">Hazır veri setleriyle ya da kendi dosyanla. Dosyan cihazından çıkmaz.</p>
        <PrimaryCta size="lg" />
      </div>
      <footer className="border-t border-border/60">
        <p className="mx-auto max-w-5xl px-4 py-6 text-center text-xs text-muted-foreground sm:px-6">
          Bilal Tarık Demir · İzmir Bakırçay Üniversitesi, YBS ·{" "}
          <a href={REPO} className="underline underline-offset-2 hover:text-foreground">
            Kaynak kod
          </a>
        </p>
      </footer>
    </section>
  );
}
