"use client";

import { AlertTriangle, ArrowRight, CheckCircle2, HeartPulse, Info, Loader2, RotateCcw, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { DataEngine } from "@/lib/data/engine";
import { isFixable, scanTable, type FixableIssue, type HealthReport, type Issue } from "@/lib/data/health";
import type { TableProfile } from "@/lib/data/types";
import { humanize } from "@/lib/chart-spec";
import { formatCell, formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { locale, t } from "@/lib/i18n";
import { rich } from "@/lib/i18n-rich";

const pct = new Intl.NumberFormat(locale(), { style: "percent", maximumFractionDigits: 1 });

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
        {t("{table} tablosu taranıyor…", { table: humanize(original.table) })}
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <p className="flex items-start gap-2 p-6 text-sm text-muted-foreground">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t("Tarama çalıştırılamadı. Veri seti yine de kullanılabilir.")}
      </p>
    );
  }

  const { report } = state;
  const fixable = report.issues.filter(isFixable);
  const info = report.issues.filter((i) => !isFixable(i));
  const open = fixable.filter((f) => !on.has(f.id));
  const toggle = (issue: FixableIssue) => onChange(on.has(issue.id) ? applied.filter((f) => f.id !== issue.id) : [...applied, issue]);

  return (
    <section aria-label={t("Veri sağlığı")} className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-local/30 bg-card/60 p-4 shadow-xs backdrop-blur-sm">
        <div className="flex flex-col gap-1">
          <p className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-local">
            <HeartPulse className="size-3.5" aria-hidden />
            {t("Veri Sağlığı • Model Kullanılmadı")}
          </p>
          <p className="text-sm text-foreground">
            {rich("{name}: {rows} satır, {cols} sütun tarandı • {fixable} düzeltilebilir, {info} bilgi", {
              name: <span className="font-semibold">{original.name}</span>,
              rows: formatInt(report.rowCount),
              cols: formatInt(original.columns.length),
              fixable: formatInt(fixable.length),
              info: formatInt(info.length),
            })}
          </p>
          <p className="font-mono text-[11px] text-muted-foreground">{t("Tarama ve düzeltmeler tarayıcıda yapılır • {ms} ms", { ms: formatInt(report.ms) })}</p>
        </div>
        {open.length > 1 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onChange(fixable)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition-all hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Wand2 className="size-3.5" aria-hidden />
            {t("Tümünü düzelt ({n})", { n: formatInt(open.length) })}
          </button>
        )}
      </header>

      {applied.length > 0 && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-sm">
          <p className="flex items-start gap-2 text-foreground">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <span>
              <span className="font-semibold">{t("Temiz görünüm etkin")}</span>{" "}
              {current.rowCount !== original.rowCount
                ? t("({n} düzeltme, {from} → {to} satır).", { n: formatInt(applied.length), from: formatInt(original.rowCount), to: formatInt(current.rowCount) })
                : t("({n} düzeltme).", { n: formatInt(applied.length) })}{" "}
              {t("Bundan sonraki sorular ve keşifler bu görünümü kullanır; önceki yanıtlar değişmez. Orijinal veri tarayıcıda saklı.")}
            </span>
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => onChange([])}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-all hover:border-foreground/30 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            {t("Orijinale dön")}
          </button>
        </div>
      )}

      {report.issues.length === 0 && (
        <p className="flex items-start gap-2 rounded-2xl border border-border/70 bg-card/60 p-4 text-sm text-foreground">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
          {t("Belirgin bir sorun bulunmadı: tekrar eden satır, farklı yazım, boş yerine yazılmış değer, metin olarak saklanmış sayı/tarih, eksik ve aykırı değer kontrol edildi.")}
        </p>
      )}

      {fixable.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="flex items-center gap-1.5 px-1 font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            <Wand2 className="size-3.5 text-outbound" aria-hidden />
            {t("Düzeltilebilir • {n}", { n: formatInt(fixable.length) })}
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
          <h3 className="flex items-center gap-1.5 px-1 font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            <Info className="size-3.5" aria-hidden />
            {t("Bilgi • otomatik düzeltilmez")}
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
        title: t("Tekrar eden satırlar"),
        body: t("{n} satır başka bir satırın birebir kopyası; toplamları ve sayımları şişirir.", { n: formatInt(issue.count) }),
        action: t("Kopyaları at"),
      };
    case "placeholder":
      return {
        title: t("Boş yerine yazılmış değerler — {col}", { col: humanize(issue.column) }),
        body: (
          <>
            {t("{n} hücrede boş anlamına gelen yazı var; analizde ayrı bir kategori gibi görünürler:", { n: formatInt(issue.count) })}{" "}
            <span className="inline-flex flex-wrap gap-1 align-middle">
              {issue.examples.map((e) => (
                <Chip key={e.value}>
                  {quote(e.value)} &times;{formatInt(e.count)}
                </Chip>
              ))}
            </span>
          </>
        ),
        action: t("Eksik değer say"),
      };
    case "spelling": {
      const shown = issue.groups.slice(0, 4);
      return {
        title: t("Aynı değerin farklı yazımları — {col}", { col: humanize(issue.column) }),
        body: (
          <>
            {t("{n} değer farklı yazılmış (büyük/küçük harf, boşluk); {rows} satır tek yazıma çekilecek.", { n: formatInt(issue.groups.length), rows: formatInt(issue.affected) })}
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
                  <ArrowRight className="size-3 text-muted-foreground" aria-label={t("olur")} />
                  <Chip>{quote(g.canonical)}</Chip>
                </li>
              ))}
              {issue.groups.length > shown.length && <li className="text-xs text-muted-foreground">{t("ve {n} değer daha", { n: formatInt(issue.groups.length - shown.length) })}</li>}
            </ul>
          </>
        ),
        action: t("Tek yazımda birleştir"),
      };
    }
    case "type": {
      return {
        title:
          issue.target === "number"
            ? t("Metin olarak saklanmış sayı — {col}", { col: humanize(issue.column) })
            : t("Metin olarak saklanmış tarih — {col}", { col: humanize(issue.column) }),
        body: (
          <>
            {issue.target === "number"
              ? t("{n} değer sayıya çevrilebiliyor; bu hâliyle toplama ve ortalama yapılamaz.", { n: formatInt(issue.converted) })
              : t("{n} değer tarihe çevrilebiliyor; bu hâliyle zaman serisi ve dönem karşılaştırması yapılamaz.", { n: formatInt(issue.converted) })}
            {issue.target === "number" && issue.style === "tr" && <> {t("Biçim: 1.234,5.")}</>}
            {issue.failed > 0 && (
              <span className="mt-1.5 flex flex-wrap items-center gap-1 text-amber-700 dark:text-amber-400">
                {t("{n} değer çevrilemiyor ve eksik değer olacak:", { n: formatInt(issue.failed) })}
                {issue.failedExamples.map((v) => (
                  <Chip key={v}>{quote(v)}</Chip>
                ))}
              </span>
            )}
          </>
        ),
        action: issue.target === "number" ? t("Sayıya çevir") : t("Tarihe çevir"),
      };
    }
    case "missing":
      return {
        title: t("Eksik değerler — {col}", { col: humanize(issue.column) }),
        body: (
          <>
            {t("{n} satırda boş ({pct}). Otomatik doldurulmaz: tahminle doldurmak veri uydurmak olur; hesaplamalarda bu satırlar dışarıda kalır.", {
              n: formatInt(issue.count),
              pct: pct.format(issue.share),
            })}
          </>
        ),
      };
    case "outlier":
      return {
        title: t("Aykırı değerler — {col}", { col: humanize(issue.column) }),
        body: (
          <>
            {t("{n} değer genel aralığın çok dışında (beklenen yaklaşık {low} – {high}):", {
              n: formatInt(issue.count),
              low: formatCell(Math.round(issue.low * 100) / 100),
              high: formatCell(Math.round(issue.high * 100) / 100),
            })}{" "}
            <span className="inline-flex flex-wrap gap-1 align-middle">
              {issue.examples.map((v) => (
                <Chip key={v}>{formatCell(v)}</Chip>
              ))}
            </span>
            {t(". Hata da olabilir gerçek de; otomatik silinmez, ortalamayı etkileyebileceğini bil.")}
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
          {applied ? t("Geri al") : action}
        </button>
        <span className="font-mono text-[11px] text-muted-foreground">{t("{n} satır", { n: formatInt(rows) })}</span>
      </div>
    </li>
  );
}
