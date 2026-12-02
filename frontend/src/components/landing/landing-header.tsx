import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/workspace/theme-toggle";

export function LandingHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/75 bg-panel/85 backdrop-blur-2xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <a href="#ust" className="flex items-center gap-2 font-heading text-lg font-bold tracking-tight text-foreground" aria-label="InsightFlow, sayfanın başı">
          <span className="size-2 rounded-full bg-local" aria-hidden />
          <span>
            Insight<span className="text-local">Flow</span>
          </span>
        </a>
        <div className="flex items-center gap-2">
          <Link
            href="/uygulama"
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-sm transition-transform hover:scale-[1.03] active:scale-95"
          >
            Uygulamayı aç
            <ArrowRight className="size-3.5" aria-hidden />
          </Link>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
