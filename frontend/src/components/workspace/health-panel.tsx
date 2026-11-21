"use client";

import { AlertTriangle, ArrowRight, CheckCircle2, HeartPulse, Info, Loader2, RotateCcw, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { DataEngine } from "@/lib/data/engine";
import { isFixable, scanTable, type FixableIssue, type HealthReport, type Issue } from "@/lib/data/health";
import type { TableProfile } from "@/lib/data/types";
import { humanize } from "@/lib/chart-spec";
import { formatCell, formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

const pct = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 1 });

// Tarama orijinal veri üzerinde yapılır ve sonucu değişmez; profil nesnesi başına bir kez çalışır.
const cache = new WeakMap<TableProfile, Promise<HealthReport>>();

function scanCached(engine: DataEngine, original: TableProfile): Promise<HealthReport> {
  let p = cache.get(original);
  if (!p) {
    p = scanTable({ query: (sql) => engine.query(sql) }, engine.sourceOf(original.table), original);
    cache.set(original, p);
    p.catch(() => cache.delete(original));
  }
  return p;
}

export type HealthState = { status: "scanning" } | { status: "error" } | { status: "done"; report: HealthReport };

/** Tablonun orijinal hâlini (bir kez) tarar. */
export function useHealthReport(getEngine: () => DataEngine | null, original: TableProfile | undefined): HealthState {
  const [done, setDone] = useState<{ for: TableProfile; state: HealthState } | null>(null);
  useEffect(() => {
    const engine = getEngine();
    if (!engine || !original) return;
    let cancelled = false;
    void scanCached(engine, original)
      .then((report): HealthState => ({ status: "done", report }))
      .catch((): HealthState => ({ status: "error" }))
      .then((state) => !cancelled && setDone({ for: original, state }));
    return () => {
      cancelled = true;
    };
  }, [getEngine, original]);
  return done && done.for === original ? done.state : { status: "scanning" };
}

/** Açık (henüz uygulanmamış) düzeltilebilir sorun sayısı; sekme rozeti için. */
export function openFixCount(state: HealthState, applied: FixableIssue[] = []): number {
  if (state.status !== "done") return 0;
  const on = new Set(applied.map((f) => f.id));
  return state.report.issues.filter((i) => isFixable(i) && !on.has(i.id)).length;
}

interface Props {
  state: HealthState;
  original: TableProfile;
  /** Tablonun şu anki (temizlenmiş olabilir) profili. */
  current: TableProfile;
  applied: FixableIssue[];
  busy: boolean;
  onChange: (fixes: FixableIssue[]) => void;
}

/** Veri Sağlığı kartı: sorunları listeler, tek tıkla düzeltir; orijinal veri saklıdır, her adım geri alınabilir. */
export function HealthPanel({ state, original, current, applied, busy, onChange }: Props) {
  const on = new Set(applied.map((f) => f.id));

  if (state.status === "scanning") {
    return (
      <p role="status" className="flex items-center gap-2 p-6 text-sm font-mono text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-local" aria-hidden />
        {humanize(original.table)} tablosu taranıyor…
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <p className="flex items-start gap-2 p-6 text-sm text-muted-foreground">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        Tarama çalıştırılamadı. Veri seti yine de kullanılabilir.
      </p>
    );
  }

  const { report } = state;
  const fixable = report.issues.filter(isFixable);
  const info = report.issues.filter((i) => !isFixable(i));
  const open = fixable.filter((f) => !on.has(f.id));
  const toggle = (issue: FixableIssue) => onChange(on.has(issue.id) ? applied.filter((f) => f.id !== issue.id) : [...applied, issue]);

  return (
    <section aria-label="Veri sağlığı" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-local/30 bg-card/60 p-4 shadow-xs backdrop-blur-sm">
        <div className="flex flex-col gap-1">
          <p className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-local">
            <HeartPulse className="size-3.5" aria-hidden />
            Veri Sağlığı &bull; Model Kullanılmadı
          </p>
          <p className="text-sm text-foreground">
            <span className="font-semibold">{original.name}</span>: {formatInt(report.rowCount)} satır, {formatInt(original.columns.length)} sütun tarandı
            {" "}&bull; {formatInt(fixable.length)} düzeltilebilir, {formatInt(info.length)} bilgi
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">Tarama ve düzeltmeler tarayıcıda yapılır &bull; {formatInt(report.ms)} ms</p>
        </div>
        {open.length > 1 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onChange(fixable)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition-all hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Wand2 className="size-3.5" aria-hidden />
            Tümünü düzelt ({formatInt(open.length)})
          </button>
        )}
      </header>

      {applied.length > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-sm">
          <p className="flex items-start gap-2 text-foreground">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <span>
              <span className="font-semibold">Temiz görünüm etkin</span> ({formatInt(applied.length)} düzeltme
              {current.rowCount !== original.rowCount && <>, {formatInt(original.rowCount)} → {formatInt(current.rowCount)} satır</>}). Bundan sonraki
              sorular ve keşifler bu görünümü kullanır; önceki yanıtlar değişmez. Orijinal veri tarayıcıda saklı.
            </span>
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => onChange([])}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-all hover:border-foreground/30 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Orijinale dön
          </button>
        </div>
      )}

      {report.issues.length === 0 && (
        <p className="flex items-start gap-2 rounded-2xl border border-border/70 bg-card/60 p-4 text-sm text-foreground">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
          Belirgin bir sorun bulunmadı: tekrar eden satır, farklı yazım, boş yerine yazılmış değer, metin olarak saklanmış sayı/tarih, eksik ve
          aykırı değer kontrol edildi.
        </p>
      )}

      {fixable.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="px-1 font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Düzeltilebilir &bull; {formatInt(fixable.length)}
          </h3>
          <ul className="flex flex-col gap-3">
            {fixable.map((issue) => (
              <IssueCard key={issue.id} issue={issue} applied={on.has(issue.id)} busy={busy} onToggle={() => toggle(issue)} />
            ))}
          </ul>
        </div>
      )}

      {info.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="px-1 font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Bilgi &bull; otomatik düzeltilmez
          </h3>
          <ul className="flex flex-col divide-y divide-border/50 rounded-2xl border border-border/50 bg-card/30">
            {info.map((issue) => (
              <InfoRow key={issue.id} issue={issue} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const quote = (v: string) => `“${v}”`;
const Chip = ({ children, muted }: { children: React.ReactNode; muted?: boolean }) => (
  <span
    className={cn(
      "inline-flex max-w-[14rem] items-center gap-1 truncate rounded-md border px-1.5 py-0.5 font-mono text-[11px] whitespace-pre",
      muted ? "border-border/60 bg-muted/40 text-muted-foreground" : "border-border/70 bg-card text-foreground",
    )}
  >
    {children}
  </span>
);

function describe(issue: Issue): { title: string; body: React.ReactNode; action?: string } {
  switch (issue.kind) {
    case "duplicates":
      return {
        title: "Tekrar eden satırlar",
        body: <>{formatInt(issue.count)} satır başka bir satırın birebir kopyası; toplamları ve sayımları şişirir.</>,
        action: "Kopyaları at",
      };
    case "placeholder":
      return {
        title: `Boş yerine yazılmış değerler — ${humanize(issue.column)}`,
        body: (
          <>
            {formatInt(issue.count)} hücrede boş anlamına gelen yazı var; analizde ayrı bir kategori gibi görünürler:{" "}
            <span className="inline-flex flex-wrap gap-1 align-middle">
              {issue.examples.map((e) => (
                <Chip key={e.value}>
                  {quote(e.value)} &times;{formatInt(e.count)}
                </Chip>
              ))}
            </span>
          </>
        ),
        action: "Eksik değer say",
      };
    case "spelling": {
      const shown = issue.groups.slice(0, 4);
      return {
        title: `Aynı değerin farklı yazımları — ${humanize(issue.column)}`,
        body: (
          <>
            {formatInt(issue.groups.length)} değer farklı yazılmış (büyük/küçük harf, boşluk); {formatInt(issue.affected)} satır tek yazıma çekilecek.
            <ul className="mt-2 flex flex-col gap-1.5">
              {shown.map((g) => (
                <li key={g.canonical} className="flex flex-wrap items-center gap-1">
                  {g.variants
                    .filter((v) => v.value !== g.canonical)
                    .map((v) => (
                      <Chip key={v.value} muted>
                        {quote(v.value)} &times;{formatInt(v.count)}
                      </Chip>
                    ))}
                  <ArrowRight className="size-3 text-muted-foreground" aria-label="olur" />
                  <Chip>{quote(g.canonical)}</Chip>
                </li>
              ))}
              {issue.groups.length > shown.length && <li className="text-xs text-muted-foreground">ve {formatInt(issue.groups.length - shown.length)} değer daha</li>}
            </ul>
          </>
        ),
        action: "Tek yazımda birleştir",
      };
    }
    case "type": {
      const what = issue.target === "number" ? "sayı" : "tarih";
      return {
        title: `Metin olarak saklanmış ${what} — ${humanize(issue.column)}`,
        body: (
          <>
            {formatInt(issue.converted)} değer {issue.target === "number" ? "sayıya" : "tarihe"} çevrilebiliyor; bu hâliyle{" "}
            {issue.target === "number" ? "toplama ve ortalama" : "zaman serisi ve dönem karşılaştırması"} yapılamaz.
            {issue.target === "number" && issue.style === "tr" && <> Biçim: 1.234,5.</>}
            {issue.failed > 0 && (
              <span className="mt-1.5 flex flex-wrap items-center gap-1 text-amber-700 dark:text-amber-400">
                {formatInt(issue.failed)} değer çevrilemiyor ve eksik değer olacak:
                {issue.failedExamples.map((v) => (
                  <Chip key={v}>{quote(v)}</Chip>
                ))}
              </span>
            )}
          </>
        ),
        action: issue.target === "number" ? "Sayıya çevir" : "Tarihe çevir",
      };
    }
    case "missing":
      return {
        title: `Eksik değerler — ${humanize(issue.column)}`,
        body: (
          <>
            {formatInt(issue.count)} satırda boş ({pct.format(issue.share)}). Otomatik doldurulmaz: tahminle doldurmak veri uydurmak olur; hesaplamalarda bu
            satırlar dışarıda kalır.
          </>
        ),
      };
    case "outlier":
      return {
        title: `Aykırı değerler — ${humanize(issue.column)}`,
        body: (
          <>
            {formatInt(issue.count)} değer genel aralığın çok dışında (beklenen yaklaşık {formatCell(Math.round(issue.low * 100) / 100)} –{" "}
            {formatCell(Math.round(issue.high * 100) / 100)}):{" "}
            <span className="inline-flex flex-wrap gap-1 align-middle">
              {issue.examples.map((v) => (
                <Chip key={v}>{formatCell(v)}</Chip>
              ))}
            </span>
            . Hata da olabilir gerçek de; otomatik silinmez, ortalamayı etkileyebileceğini bil.
          </>
        ),
      };
  }
}

/** Düzeltmenin dokunacağı satır sayısı (karttaki rozet). */
function affectedRows(issue: FixableIssue): number {
  switch (issue.kind) {
    case "duplicates":
      return issue.count;
    case "placeholder":
      return issue.count;
    case "spelling":
      return issue.affected;
    case "type":
      return issue.converted + issue.failed;
  }
}

/** Bilgi notları: düzeltme düğmesi yok, daha sade satırlar. */
function InfoRow({ issue }: { issue: Issue }) {
  const { title, body } = describe(issue);
  return (
    <li data-issue={issue.kind} className="flex flex-col gap-1 px-4 py-3 text-sm">
      <p className="flex items-center gap-1.5 font-medium text-foreground/90">
        <Info className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="break-words">{title}</span>
      </p>
      <div className="text-[13px] leading-relaxed text-muted-foreground">{body}</div>
    </li>
  );
}

function IssueCard({ issue, applied, busy, onToggle }: { issue: FixableIssue; applied: boolean; busy: boolean; onToggle: () => void }) {
  const { title, body, action } = describe(issue);
  const rows = affectedRows(issue);
  return (
    <li
      data-issue={issue.kind}
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-l-4 p-4 text-sm shadow-xs backdrop-blur-sm sm:flex-row sm:items-start sm:justify-between",
        applied ? "border-emerald-500/40 border-l-emerald-500 bg-emerald-500/5" : "border-border/70 border-l-amber-500 bg-card/70",
      )}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex items-center gap-1.5 font-semibold text-foreground">
          {applied ? (
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
          ) : (
            <AlertTriangle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          )}
          <span className="break-words">{title}</span>
        </p>
        <div className="text-foreground/85 leading-relaxed">{body}</div>
      </div>
      <div className="flex shrink-0 items-center gap-2 self-start sm:flex-col sm:items-end">
        <button
          type="button"
          disabled={busy}
          onClick={onToggle}
          aria-pressed={applied}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer",
            applied ? "border-border/70 bg-card text-foreground hover:border-foreground/30" : "border-primary bg-primary text-primary-foreground hover:opacity-90",
          )}
        >
          {applied ? <RotateCcw className="size-3.5" aria-hidden /> : <Wand2 className="size-3.5" aria-hidden />}
          {applied ? "Geri al" : action}
        </button>
        <span className="font-mono text-[11px] text-muted-foreground">{formatInt(rows)} satır</span>
      </div>
    </li>
  );
}
