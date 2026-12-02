import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { DataMorphCanvas } from "@/components/ui/data-morph-canvas";
import { LandingHeader } from "./landing-header";
import { Story } from "./story";

/*
 * Tanıtım sayfası (müşteriye dönük): açılışta ad, ardından kaydırmayla ilerleyen
 * "dağınık veri → tablo → soru + SQL → grafik" hikâyesi, sonunda tek çağrı.
 * Teknik ölçümler (doğruluk, güvenlik testleri) README'de; burada yok.
 */

const REPO = "https://github.com/Tarikd-a11b/insightflow";
const NAME = "InsightFlow";

export function LandingPage() {
  return (
    <div className="min-h-screen overflow-x-clip bg-background text-foreground selection:bg-outbound/20">
      <LandingHeader />
      <main>
        <Intro />
        <Story />
        <Closing />
      </main>
    </div>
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

function Intro() {
  return (
    <section id="ust" className="relative flex min-h-[calc(100svh-3.5rem)] flex-col items-center justify-center overflow-hidden">
      <DataMorphCanvas />
      <div className="ambient-glow ambient-glow-indigo top-1/4 left-1/2 size-96 -translate-x-1/2 opacity-30 sm:size-[40rem]" aria-hidden />
      <div className="relative z-10 flex flex-col items-center gap-6 px-4 text-center">
        <h1 aria-label={NAME} className="font-heading text-[clamp(3.2rem,13vw,9.5rem)] leading-none font-bold tracking-tighter">
          {NAME.split("").map((ch, i) => (
            <span
              key={i}
              aria-hidden
              className={`inline-block animate-[letter-in_0.8s_cubic-bezier(0.22,1,0.36,1)_both] ${i >= 7 ? "text-local" : ""}`}
              style={{ animationDelay: `${150 + i * 70}ms` }}
            >
              {ch}
            </span>
          ))}
        </h1>
        <span className="-mt-2 h-1 w-40 origin-left rounded-full bg-gradient-to-r from-outbound via-local to-local animate-[line-draw_0.9s_ease-out_1s_both] sm:w-64" aria-hidden />
        <p className="max-w-xl text-lg text-muted-foreground animate-[rise-in_0.8s_ease-out_1.3s_both] sm:text-2xl">
          Verine Türkçe sor, cevabı <span className="font-semibold text-foreground">grafikle</span> al.
        </p>
        <div className="animate-[rise-in_0.8s_ease-out_1.5s_both]">
          <PrimaryCta size="lg" />
        </div>
      </div>
      <a
        href="#nasil"
        className="absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 text-xs text-muted-foreground animate-[rise-in_0.8s_ease-out_1.9s_both] hover:text-foreground"
      >
        Nasıl çalışır
        <ChevronDown className="size-5 animate-bounce" aria-hidden />
      </a>
    </section>
  );
}

function Closing() {
  return (
    <section aria-labelledby="kapanis-baslik" className="border-t border-border/60 bg-panel/60">
      <div className="mx-auto flex max-w-5xl flex-col items-center gap-6 px-4 py-24 text-center sm:px-6 sm:py-32">
        <h2 id="kapanis-baslik" className="font-heading text-4xl font-bold tracking-tight text-balance sm:text-6xl">
          Sıra senin <span className="text-local">sorunda.</span>
        </h2>
        <p className="max-w-md text-muted-foreground">Hazır örnek verilerle hemen dene ya da kendi dosyanı yükle. Kayıt gerekmez.</p>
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
