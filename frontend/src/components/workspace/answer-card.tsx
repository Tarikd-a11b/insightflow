"use client";

import { AlertTriangle, BarChart3, Check, ChevronDown, ChevronRight, Compass, Copy, CornerDownRight, Lightbulb, Microscope, Database, Download, FileDown, FileSpreadsheet, Image as ImageIcon, Info, LineChart, Loader2, PieChart, Pin, PinOff, RefreshCw, SearchX, ShieldCheck, Sparkles, Table2, Terminal, TrendingDown, TrendingUp, Unplug, Wrench, Zap } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ApiError, requestSummary, summaryPayload, type ChartKind } from "@/lib/api";
import type { AskOutcome, AskStep } from "@/lib/ask";
import type { ValueMiss } from "@/lib/data/value-miss";
import { getAvailableChartKinds, type ChartKindOption } from "@/lib/chart-spec";
import { downloadChartAsPng, downloadCsv } from "@/lib/export";
import { formatInt } from "@/lib/format";
import { pinStore } from "@/lib/pins";
import type { ReportItem } from "@/lib/report";
import { cn } from "@/lib/utils";
import { describeMeasures, describeResult, isEmptyResult } from "@/lib/answer-text";
import { whyTarget } from "@/lib/why";
import { ResultView } from "./result-view";
import { WhyPanel, type WhyContext } from "./why-panel";
import { t } from "@/lib/i18n";
import { rich } from "@/lib/i18n-rich";

/** Soru adımları: sunucu uyanırken kuyrukta bekleme + onarım döngüsünün adımları. */
export type TurnStep = AskStep | { kind: "waiting" };

export interface Turn {
  id: number;
  question: string;
  step: TurnStep | null;
  /** Takip sorusuysa bağlam alınan tur. */
  parentId?: number;
  /** "explore": otomatik keşiften gelen, model kullanılmadan üretilmiş içgörü. */
  origin?: "explore";
  /** Aynı anda üretilen kartlar (keşif) listede kendi sıralarını korur. */
  batch?: number;
  outcome: AskOutcome | null;
  /** Soru kutusundaki "Görünüm" tercihi: uygunsa yanıt bu grafikle açılır. */
  preferredChart?: ChartKind;
}

type Answer = Extract<AskOutcome, { kind: "answer" }>;

const STEP_TEXT: Record<TurnStep["kind"], string> = {
  waiting: t("Yanıt motoru uyanıyor; hazır olunca soru gönderilecek…"),
  writing: t("Soru SQL sorgusuna çevriliyor…"),
  running: t("Sorgu tarayıcındaki veritabanında çalışıyor…"),
  repairing: t("Sorgu veriyle uyuşmadı, düzeltiliyor…"),
};

function stepText(step: TurnStep): string {
  return step.kind === "repairing" ? t("Self-Healing: Hata otomatik onarılıyor ({n}/3)…", { n: step.attempt }) : STEP_TEXT[step.kind];
}

export function AnswerCard({
  turn,
  datasetName,
  onStop,
  onContinue,
  onRetryWithValues,
  isContext = false,
  parentQuestion,
  tableNames = [],
  why,
}: {
  /** Boş sonuçta tutmayan filtre değerleri bulunduysa: değerleri onayla paylaşıp yeniden sorma. */
  onRetryWithValues?: (id: number) => void;
  turn: Turn;
  /** Verilirse zaman serisi yanıtlarında "Neden Değişti?" analizi sunulur. */
  why?: WhyContext;
  datasetName: string;
  /** Ek tablo adları: yönetici özetinde sunucu SQL'i bu tablolarla doğrular. */
  tableNames?: string[];
  onStop: () => void;
  onContinue: (id: number) => void;
  isContext?: boolean;
  parentQuestion?: string;
}) {
  const { outcome } = turn;
  const rows = outcome?.kind === "answer" ? outcome.result.rows.length : null;
  return (
    <article
      data-turn={turn.id}
      className={cn("surface overflow-hidden rounded-xl", isContext && "border-outbound/45")}
    >
      <header className="flex flex-col gap-1 border-b border-border/80 bg-muted/40 px-4 py-3.5 sm:px-5">
        <p className="flex flex-wrap items-center gap-2 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
          {turn.origin === "explore" ? (
            <span className="inline-flex items-center gap-1.5 normal-case tracking-normal text-local">
              <Compass className="size-3.5" aria-hidden />
              {t("Otomatik EDA Keşif Analizi • Model Kullanılmadı")}
            </span>
          ) : (
            <span>{t("Analiz raporu")}</span>
          )}
          {rows !== null && (
            <>
              <span aria-hidden>•</span>
              <span className="tabular normal-case tracking-normal">{t("{n} satır", { n: formatInt(rows) })}</span>
            </>
          )}
        </p>
        {parentQuestion && (
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <CornerDownRight className="size-3.5 shrink-0 text-outbound" aria-hidden />
            <span className="truncate">{t("“{q}” sorgusunun devamı", { q: parentQuestion })}</span>
          </p>
        )}
        <h3 className="text-[15px] leading-snug font-semibold text-foreground">{turn.question}</h3>
      </header>
      <div className="flex flex-col gap-4 p-4 sm:p-5">

      {!outcome && turn.step && (
        <div className="flex items-center gap-3">
          <p role="status" className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
            <Loader2 className="size-4 animate-spin text-outbound" aria-hidden />
            {stepText(turn.step)}
          </p>
          <button
            type="button"
            onClick={onStop}
            className="rounded-md border bg-card px-2 py-0.5 text-xs text-muted-foreground hover:text-foreground"
          >
            {t("Durdur")}
          </button>
        </div>
      )}

      {outcome?.kind === "unanswerable" && (outcome.offTopic ? (
        <div role="note" data-off-topic className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm">
          <Unplug className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          <span className="flex flex-col gap-0.5">
            <span className="font-medium text-foreground">{t("Bu soru yüklediğin veriyle ilgili değil")}</span>
            <span className="text-muted-foreground">{outcome.reason}</span>
            <span className="text-xs text-muted-foreground">{t("InsightFlow yalnızca veri setindeki sütunlardan hesaplanabilen soruları cevaplar; genel bilgi sorularına cevap uydurmaz.")}</span>
          </span>
        </div>
      ) : (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <SearchX className="mt-0.5 size-4 shrink-0" aria-hidden />
          {outcome.reason}
        </p>
      ))}

      {outcome?.kind === "failed" && (
        <div role="alert" className="flex flex-col gap-2">
          <p className="flex items-start gap-2 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {outcome.message}
          </p>
          {outcome.lastSql && <SqlPeek sql={outcome.lastSql} />}
        </div>
      )}

      {outcome?.kind === "answer" && (
        <AnswerBody question={turn.question} answer={outcome} preferredChart={turn.preferredChart} datasetName={datasetName} tableNames={tableNames} why={why} fromExplore={turn.origin === "explore"} onContinue={() => onContinue(turn.id)} onRetryWithValues={onRetryWithValues && (() => onRetryWithValues(turn.id))} />
      )}
      </div>
    </article>
  );
}

const CHART_ICONS: Record<ChartKind, typeof BarChart3> = {
  bar: BarChart3,
  line: LineChart,
  donut: PieChart,
  scatter: Zap,
  kpi: Sparkles,
  table: Table2,
};

function AnswerBody({
  question,
  answer,
  datasetName,
  onContinue,
  tableNames,
  why,
  fromExplore = false,
  preferredChart,
  onRetryWithValues,
}: {
  onRetryWithValues?: () => void;
  preferredChart?: ChartKind;
  question: string;
  /** Keşif kartının açıklaması zaten bulgu cümlesi; ikinci bir cevap cümlesi eklenmez. */
  fromExplore?: boolean;
  answer: Answer;
  datasetName: string;
  onContinue: () => void;
  tableNames: string[];
  why?: WhyContext;
}) {
  const chartOptions = useMemo(() => getAvailableChartKinds(answer.result), [answer.result]);
  const initialChart = useMemo<ChartKind>(() => {
    if (preferredChart && chartOptions.some((o) => o.kind === preferredChart && o.available)) return preferredChart;
    const directMatch = chartOptions.find((o) => o.kind === answer.chart && o.available);
    if (directMatch) return answer.chart;
    const firstAvailable = chartOptions.find((o) => o.available);
    return firstAvailable ? firstAvailable.kind : "table";
  }, [chartOptions, answer.chart, preferredChart]);

  const [selectedChart, setSelectedChart] = useState<ChartKind>(initialChart);
  const [pinId, setPinId] = useState<string | null>(null);
  const [summary, setSummary] = useState<string | undefined>(undefined);
  const [whyOpen, setWhyOpen] = useState(false);
  const target = useMemo(() => (why ? whyTarget(answer.result) : null), [why, answer.result]);
  const resultRef = useRef<HTMLDivElement>(null);
  const empty = isEmptyResult(answer.result);
  const measures = useMemo(() => (fromExplore || empty ? [] : describeMeasures(answer.sql)), [fromExplore, empty, answer.sql]);
  const answerText = useMemo(
    () => (fromExplore || empty ? null : describeResult(answer.result, answer.limited && answer.result.rows.length >= 1000)),
    [fromExplore, empty, answer.result, answer.limited],
  );

  function onSummary(text: string) {
    setSummary(text);
    if (pinId) void pinStore.update(pinId, { summary: text }).catch(() => {});
  }

  return (
    <>
      {answer.usesData === false && (
        <div role="alert" data-not-from-data className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm">
          <Unplug className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
          <span className="flex flex-col gap-0.5">
            <span className="font-medium text-foreground">{t("Bu cevap veri setinden gelmiyor")}</span>
            <span className="text-xs text-muted-foreground">{t("Sorgu hiçbir tabloyu okumadı; aşağıdaki değerleri yapay zekâ kendisi yazdı. Doğruluğu senin verinle kontrol edilmedi.")}</span>
          </span>
        </div>
      )}
      {answerText && (
        <p data-answer className="-mx-4 -mt-4 flex items-start gap-2.5 border-b border-border/80 bg-outbound-soft/50 px-4 py-3.5 text-sm leading-relaxed text-foreground sm:-mx-5 sm:-mt-5 sm:px-5">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-outbound" aria-hidden />
          <span className="font-medium">{answerText}</span>
        </p>
      )}
      {answerText ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium">{t("Nasıl hesaplandı:")}</span> {answer.explanation}
        </p>
      ) : (
        <p className="text-sm leading-relaxed text-foreground/90">{answer.explanation}</p>
      )}
      {measures.length > 0 && (
        <p data-measures className="-mt-2 text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium">{t("Ölçü:")}</span>{" "}
          {measures.map((m, i) => (
            <span key={m.name}>
              {i > 0 && " · "}
              <span className="text-foreground/80">{m.name}</span> = {m.description}
            </span>
          ))}
        </p>
      )}

      {empty ? (
        answer.valueMisses?.length ? (
          <ValueMissNotice misses={answer.valueMisses} onRetry={onRetryWithValues} />
        ) : (
          <p className="text-sm text-muted-foreground">{t("Sorgu çalıştı ama koşula uyan kayıt yok. Filtreyi genişletmeyi deneyin.")}</p>
        )
      ) : (
        <>
          {/* Akıllı Grafik & Görünüm Değiştirici (Dynamic Chart Switcher with Heuristics) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div role="tablist" aria-label={t("Görselleştirme Seçimi")} className="inline-flex flex-wrap items-center gap-0.5 rounded-md border border-border bg-card p-0.5 text-[11px]">
              {chartOptions.map((opt) => {
                const Icon = CHART_ICONS[opt.kind] ?? BarChart3;
                const isSelected = selectedChart === opt.kind;
                return (
                  <button
                    key={opt.kind}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    disabled={!opt.available}
                    onClick={() => opt.available && setSelectedChart(opt.kind)}
                    title={opt.available ? t("{chart} Grafiğine Geç", { chart: opt.label }) : `${opt.label}: ${opt.reason}`}
                    className={cn(
                      "group relative flex items-center gap-1.5 rounded px-2 py-1 text-[11px] font-medium transition-colors select-none",
                      isSelected
                        ? "bg-outbound-soft text-outbound font-semibold"
                        : opt.available
                        ? "text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                        : "text-muted-foreground/35 cursor-not-allowed opacity-50",
                    )}
                  >
                    <Icon className={cn("size-3.5", isSelected ? "text-outbound" : opt.available ? "text-muted-foreground" : "text-muted-foreground/30")} aria-hidden />
                    <span>{opt.label}</span>
                    {!opt.available && (
                      <span className="ml-0.5 inline-block size-1.5 rounded-full bg-muted-foreground/40" />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <PinButton question={question} answer={{ ...answer, chart: selectedChart }} answerText={answerText ?? undefined} datasetName={datasetName} pinId={pinId} onPinChange={setPinId} summary={summary} />
              <button
                type="button"
                onClick={onContinue}
                className="flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-outbound hover:text-outbound cursor-pointer"
              >
                <CornerDownRight className="size-3.5 text-outbound" aria-hidden />
                {t("Takip sorusu")}
              </button>
              {target && (
                <button
                  type="button"
                  onClick={() => setWhyOpen((o) => !o)}
                  aria-expanded={whyOpen}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-all cursor-pointer",
                    whyOpen ? "border-local/60 bg-secondary font-medium text-foreground" : "border-border/70 bg-card text-muted-foreground hover:border-local/60 hover:text-foreground hover:shadow-xs",
                  )}
                  title={t("İki dönem arasındaki değişimi kategorilere böl (tarayıcıda, model kullanmadan)")}
                >
                  <Microscope className="size-3.5 text-local" aria-hidden />
                  {t("Neden değişti?")}
                </button>
              )}
              <DownloadMenu
                question={question}
                result={answer.result}
                chartRef={selectedChart !== "table" && selectedChart !== "kpi" ? resultRef : null}
                reportItem={{ question, datasetName, answer: answerText ?? undefined, explanation: answer.explanation, sql: answer.sql, chart: selectedChart, result: answer.result, summary }}
              />
            </div>
          </div>

          <div ref={resultRef}>
            <ResultView result={answer.result} chart={selectedChart} mode={selectedChart === "table" ? "table" : "auto"} />
          </div>
          {whyOpen && target && why && <WhyPanel sql={answer.sql} result={answer.result} target={target} context={why} />}
        </>
      )}

      {/* Sorgu bilgi şeridi: süre, satır sayısı, güvenlik denetimi */}
      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground tabular">
        <span className="flex items-center gap-1 text-local font-semibold">
          <Database className="size-3" />
          {t("Hesaplama: {n} ms", { n: formatInt(answer.result.ms) })}
        </span>
        <span className="text-border">&bull;</span>
        <span className="flex items-center gap-1 text-foreground">
          <Table2 className="size-3 text-muted-foreground" />
          {t("{n} satır", { n: formatInt(answer.result.rows.length) })}
          {answer.limited && answer.result.rows.length >= 1000 ? ` ${t("(ilk {n})", { n: formatInt(1000) })}` : ""}
        </span>
        <span className="text-border">&bull;</span>
        <span>{t("Toplam: {n} ms", { n: formatInt(answer.totalMs) })}</span>
        <span className="text-border">&bull;</span>
        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="size-3" />
          {t("Güvenlik denetiminden geçti")}
        </span>
        {answer.repairs > 0 && (
          <>
            <span className="text-border">&bull;</span>
            <span className="flex items-center gap-1 text-outbound font-medium">
              <Wrench className="size-3" aria-hidden />
              {t("{n} Self-Healing Onarım", { n: answer.repairs })}
            </span>
          </>
        )}
      </div>

      {!empty && <ExecutiveSummary question={question} answer={answer} tableNames={tableNames} onDone={onSummary} />}
      <SqlPeek sql={answer.sql} />
    </>
  );
}

/**
 * Boş sonucun yerel teşhisi: model filtreye verideki yazımla tutmayan bir değer yazdı. Gerçek değerler burada
 * yalnızca kullanıcıya gösterilir; modele, düğmeye basılırsa o sütun için gider.
 */
/** Aynı sütundaki birden çok tutmayan değer tek satırda gösterilir; adaylar birleştirilir. */
function groupMisses(misses: ValueMiss[]) {
  const groups = new Map<string, { table: string; column: string; literals: string[]; candidates: string[]; complete: boolean }>();
  for (const m of misses) {
    const key = `${m.table}.${m.column}`;
    const g = groups.get(key) ?? { table: m.table, column: m.column, literals: [], candidates: [], complete: m.complete };
    g.literals.push(m.literal);
    for (const v of m.candidates) if (!g.candidates.includes(v)) g.candidates.push(v);
    groups.set(key, g);
  }
  return [...groups.values()];
}

function ValueMissNotice({ misses, onRetry }: { misses: ValueMiss[]; onRetry?: () => void }) {
  const canRetry = misses.some((m) => m.candidates.length > 0);
  return (
    <div role="note" data-value-miss className="flex flex-col gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm">
      <p className="flex items-start gap-2.5">
        <SearchX className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium text-foreground">{t("Filtredeki değer verinde geçmiyor, bu yüzden sonuç boş")}</span>
          <span className="text-xs text-muted-foreground">
            {t("Yapay zekâ verinin satırlarını görmediği için değerin yazımını tahmin etti. Kontrol tarayıcında, kendi verinle yapıldı.")}
          </span>
        </span>
      </p>
      <ul className="flex flex-col gap-1.5 pl-6.5 text-xs">
        {groupMisses(misses).map((g) => (
          <li key={`${g.table}.${g.column}`} className="flex flex-col gap-1">
            <span className="text-foreground">
              {rich("{column} sütununda {values} yok.", {
                column: <code className="rounded bg-muted px-1 font-mono">{g.column}</code>,
                values: g.literals.map((l) => `“${l}”`).join(", "),
              })}{" "}
              {g.candidates.length ? (g.complete ? t("Bu sütundaki değerler:") : t("En yakın değerler:")) : t("Benzer bir değer bulunamadı.")}
            </span>
            {g.candidates.length > 0 && (
              <span className="flex flex-wrap gap-1">
                {g.candidates.map((v) => (
                  <span key={v} className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px]">{v}</span>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      {canRetry && onRetry && (
        <div className="flex flex-wrap items-center gap-2 pl-6.5">
          <button
            type="button"
            data-retry-values
            onClick={onRetry}
            className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90"
          >
            <RefreshCw className="size-3.5" aria-hidden />
            {t("Bu değerleri modelle paylaşıp yeniden sor")}
          </button>
          <span className="text-[11px] text-muted-foreground">{t("Yalnızca yukarıdaki değerler gider; satırlar gitmez.")}</span>
        </div>
      )}
    </div>
  );
}

function PinButton({
  question,
  answer,
  datasetName,
  pinId,
  onPinChange: setPinId,
  summary,
  answerText,
}: {
  question: string;
  answer: Answer;
  answerText?: string;
  datasetName: string;
  pinId: string | null;
  onPinChange: (id: string | null) => void;
  summary?: string;
}) {
  const [failed, setFailed] = useState(false);

  async function toggle() {
    setFailed(false);
    try {
      if (pinId) {
        await pinStore.remove(pinId);
        setPinId(null);
      } else {
        const pin = await pinStore.add({
          datasetName,
          question,
          answer: answerText,
          explanation: answer.explanation,
          sql: answer.sql,
          chart: answer.chart,
          result: answer.result,
          summary,
        });
        setPinId(pin.id);
      }
    } catch {
      setFailed(true);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void toggle()}
        aria-pressed={pinId !== null}
        className={cn(
          "flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-all cursor-pointer",
          pinId ? "border-foreground/30 bg-secondary text-foreground font-medium" : "border-border/70 bg-card text-muted-foreground hover:text-foreground hover:shadow-xs",
        )}
      >
        {pinId ? <PinOff className="size-3.5" aria-hidden /> : <Pin className="size-3.5" aria-hidden />}
        {pinId ? t("Panodan kaldır") : t("Panoya sabitle")}
      </button>
      {failed && <span className="text-xs text-destructive">{t("Pano bu tarayıcıda kaydedilemedi.")}</span>}
    </>
  );
}

/** Tek analizlik PDF rapor; zaman damgası tıklama anında alınır. */
async function downloadSingleReport(item: Omit<ReportItem, "createdAt">) {
  const { downloadReport } = await import("@/lib/report");
  await downloadReport([{ ...item, createdAt: Date.now() }]);
}

const slugOf = (question: string, fallback: string) =>
  question.slice(0, 30).toLowerCase().replace(/[^a-z0-9ğüşıöç]+/gi, "-").replace(/^-|-$/g, "") || fallback;

/**
 * Cevabın üç indirme biçimi tek menüde: PDF rapor, CSV tablo, PNG grafik (grafik görünümündeyken).
 * Klavye: oklarla gezilir, Esc kapatır ve odağı düğmeye geri verir; dışarı tıklamak da kapatır.
 */
function DownloadMenu({
  question,
  result,
  chartRef,
  reportItem,
}: {
  question: string;
  result: Answer["result"];
  chartRef: React.RefObject<HTMLDivElement | null> | null;
  reportItem: Omit<ReportItem, "createdAt">;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<"pdf" | "png" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function onMenuKey(e: React.KeyboardEvent<HTMLDivElement>) {
    const items = [...(rootRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  async function run(kind: "pdf" | "csv" | "png") {
    setOpen(false);
    setError(null);
    try {
      if (kind === "csv") {
        downloadCsv(result, `insightflow-${slugOf(question, t("veri"))}.csv`);
        return;
      }
      setBusy(kind);
      if (kind === "pdf") {
        await downloadSingleReport(reportItem);
      } else if (chartRef?.current) {
        await downloadChartAsPng(chartRef.current, `insightflow-${slugOf(question, t("grafik"))}.png`);
      }
    } catch {
      setError(kind === "pdf" ? t("PDF oluşturulamadı.") : t("Grafik resmi oluşturulamadı."));
    } finally {
      setBusy(null);
    }
  }

  const items: { kind: "pdf" | "csv" | "png"; label: string; hint: string; icon: typeof FileDown }[] = [
    { kind: "pdf", label: t("PDF rapor"), hint: t("grafik, cevap ve SQL"), icon: FileDown },
    { kind: "csv", label: t("CSV tablo"), hint: t("Excel'de açılır"), icon: FileSpreadsheet },
    ...(chartRef ? [{ kind: "png" as const, label: t("PNG grafik"), hint: t("yüksek çözünürlük"), icon: ImageIcon }] : []),
  ];

  return (
    <div ref={rootRef} className="relative" onKeyDown={open ? onMenuKey : undefined}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        disabled={busy !== null}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 py-1 text-xs text-muted-foreground transition-all hover:text-foreground hover:shadow-xs disabled:opacity-60 cursor-pointer"
      >
        {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Download className="size-3.5" aria-hidden />}
        {busy === "pdf" ? t("PDF hazırlanıyor…") : busy === "png" ? t("Resim hazırlanıyor…") : t("İndir")}
        <ChevronDown className={cn("size-3 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={t("İndirme biçimi")}
          className="absolute left-0 top-full z-30 mt-1 flex w-52 sm:left-auto sm:right-0 flex-col gap-0.5 rounded-xl border border-border/80 bg-popover p-1 shadow-lg"
        >
          {items.map((it) => (
            <button
              key={it.kind}
              type="button"
              role="menuitem"
              onClick={() => void run(it.kind)}
              className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs text-foreground outline-none hover:bg-muted focus-visible:bg-muted"
            >
              <it.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="flex flex-col">
                <span className="font-medium">{it.label}</span>
                <span className="text-[11px] text-muted-foreground">{it.hint}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {error && (
        <span role="alert" className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1 whitespace-nowrap text-xs text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}

type SummaryState =
  | { status: "idle" }
  | { status: "confirm" }
  | { status: "loading" }
  | { status: "done"; text: string; rows: number }
  | { status: "error"; message: string };

function ExecutiveSummary({
  question,
  answer,
  tableNames,
  onDone,
}: {
  question: string;
  answer: Answer;
  tableNames: string[];
  onDone: (text: string) => void;
}) {
  const [state, setState] = useState<SummaryState>({ status: "idle" });
  const payload = useMemo(() => summaryPayload(answer.result), [answer]);

  if (!payload.ok) {
    return <p className="text-xs text-muted-foreground">{t("Yönetici özeti: {reason}", { reason: payload.reason })}</p>;
  }

  async function send() {
    if (!payload.ok) return;
    setState({ status: "loading" });
    try {
      const text = await requestSummary({ question, sql: answer.sql, columns: payload.columns, rows: payload.rows, tables: tableNames });
      setState({ status: "done", text, rows: payload.rows.length });
      onDone(text);
    } catch (err) {
      setState({ status: "error", message: err instanceof ApiError ? err.message : t("Özet oluşturulamadı.") });
    }
  }

  if (state.status === "idle") {
    return (
      <button
        type="button"
        onClick={() => setState({ status: "confirm" })}
        className="flex items-center gap-1.5 self-start rounded-xl border border-outbound/30 bg-outbound-soft/50 px-3 py-1.5 text-xs font-medium text-outbound transition-all hover:border-outbound hover:bg-outbound-soft hover:shadow-xs cursor-pointer"
      >
        <Sparkles className="size-3.5 text-outbound" aria-hidden />
        {t("Yönetici Özeti Çıkar")}
      </button>
    );
  }

  if (state.status === "confirm") {
    return (
      <div className="flex flex-col gap-3 rounded-xl border border-outbound/40 bg-outbound-soft/60 p-3 text-xs">
        <p>
          {rich("Özet için bu sonucun {rows} ({cols}) yapay zekâya gönderilecek. Dosyandaki ham kayıtlar gönderilmez; yalnızca yukarıdaki toplu tablo gider.", {
            rows: <b>{t("{n} satırı", { n: payload.rows.length })}</b>,
            cols: payload.columns.join(", "),
          })}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void send()}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 cursor-pointer"
          >
            {t("Gönder ve Özetle")}
          </button>
          <button
            type="button"
            onClick={() => setState({ status: "idle" })}
            className="rounded-lg border bg-card px-3 py-1.5 text-xs hover:bg-muted cursor-pointer"
          >
            {t("Vazgeç")}
          </button>
        </div>
      </div>
    );
  }

  if (state.status === "loading") {
    return (
      <p role="status" className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin text-outbound" aria-hidden />
        {t("Yönetici özeti yazılıyor…")}
      </p>
    );
  }

  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
        <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
        {state.message}
        <button
          type="button"
          onClick={() => setState({ status: "confirm" })}
          className="rounded-md border bg-card px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
        >
          {t("Tekrar dene")}
        </button>
      </div>
    );
  }

  return (
    <figure className="flex flex-col gap-2 rounded-2xl border border-outbound/30 bg-outbound-soft/30 p-4 animate-in fade-in shadow-xs backdrop-blur-sm">
      <figcaption className="text-[11px] font-mono text-outbound font-semibold flex items-center justify-between border-b border-outbound/20 pb-2">
        <span className="flex items-center gap-1.5">
          <Sparkles className="size-3.5 text-outbound" />
          {t("YÖNETİCİ İÇGÖRÜSÜ • Modele {n} satırlık toplu sonuç iletildi", { n: state.rows })}
        </span>
        <span className="text-[10px] font-normal uppercase tracking-wider text-muted-foreground">{t("Yönetici özeti")}</span>
      </figcaption>
      <blockquote className="pt-1">
        <FormattedExecutiveText text={state.text} />
      </blockquote>
    </figure>
  );
}

function FormattedExecutiveText({ text }: { text: string }) {
  const lines = text.split("\n").filter((l) => l.trim().length > 0);

  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed text-foreground">
      {lines.map((line, idx) => {
        // Sunucu biçimi: 1. satır başlık (sorunun cevabı), "• " maddeler, "◆ " analiz, "➜ " öneriler, "⚠ " uyarı.
        if (line.trim().startsWith("◆")) {
          return (
            <div key={idx} data-summary-insight className="mt-1 rounded-lg border-l-2 border-outbound bg-outbound-soft/40 px-3 py-2">
              <p className="mb-0.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-outbound">
                <Microscope className="size-3.5" aria-hidden />
                {t("Analiz")}
              </p>
              <p>{line.trim().replace(/^◆\s*/, "")}</p>
            </div>
          );
        }
        if (line.trim().startsWith("➜")) {
          const first = !lines[idx - 1]?.trim().startsWith("➜");
          return (
            <div key={idx} data-summary-recommendation className="flex flex-col gap-1">
              {first && (
                <p className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  <Lightbulb className="size-3.5" aria-hidden />
                  {t("Öneriler")}
                </p>
              )}
              <p className="flex items-start gap-2 pl-1.5">
                <ChevronRight className="mt-1 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                <span className="flex-1">{line.trim().replace(/^➜\s*/, "")}</span>
              </p>
            </div>
          );
        }
        if (line.trim().startsWith("⚠")) {
          return (
            <p key={idx} data-summary-caveat className="mt-1 flex items-start gap-2 rounded-md bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {line.trim().replace(/^⚠\s*/, "")}
            </p>
          );
        }
        if (idx === 0 && lines.length > 1 && !/^[•\-*]\s+/.test(line.trim())) {
          return (
            <p key={idx} data-summary-headline className="text-[15px] font-semibold leading-snug text-foreground">
              {line.trim()}
            </p>
          );
        }
        const isBullet = /^[•\-*]\s+/.test(line.trim());
        const cleanLine = line.trim().replace(/^[•\-*]\s+/, "");
        const tokens = cleanLine.split(/(\b(?:artış|büyüme|yükseliş|rekor|zirve|düşüş|azalış|daralma|gerileme|kayıp|risk|increase|increased|growth|grew|rise|rose|record|peak|decrease|decreased|decline|declined|drop|dropped|fell|loss)\b|[-+]?%?\d+(?:[.,]\d+)?%?)/gi);

        return (
          <p key={idx} className={cn("flex items-start gap-2", isBullet && "pl-1.5")}>
            {isBullet && <span className="mt-2 size-1.5 shrink-0 rounded-full bg-outbound" aria-hidden />}
            <span className="flex-1">
              {tokens.map((token, tIdx) => {
                const lower = token.toLowerCase();
                const isGrowth = /^(artış|büyüme|yükseliş|rekor|zirve|increase|increased|growth|grew|rise|rose|record|peak)$/.test(lower) || /^\+|^%\+/.test(token);
                const isDecline = /^(düşüş|azalış|daralma|gerileme|kayıp|risk|decrease|decreased|decline|declined|drop|dropped|fell|loss)$/.test(lower) || /^-\d|^%-\d/.test(token);

                if (isGrowth) {
                  return (
                    <span
                      key={tIdx}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 mx-0.5 align-baseline"
                    >
                      <TrendingUp className="size-3 shrink-0" />
                      {token}
                    </span>
                  );
                }
                if (isDecline) {
                  return (
                    <span
                      key={tIdx}
                      className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 px-1.5 py-0.5 font-mono text-xs font-semibold text-rose-600 dark:text-rose-400 border border-rose-500/25 mx-0.5 align-baseline"
                    >
                      <TrendingDown className="size-3 shrink-0" />
                      {token}
                    </span>
                  );
                }
                if (/\d+%/.test(token) || /%\d+/.test(token)) {
                  return (
                    <span key={tIdx} className="font-mono font-semibold text-foreground underline decoration-outbound/50 decoration-2 underline-offset-2">
                      {token}
                    </span>
                  );
                }
                return token;
              })}
            </span>
          </p>
        );
      })}
    </div>
  );
}

function SqlPeek({ sql }: { sql: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <details className="group -mx-4 -mb-4 border-t border-border/80 bg-muted/30 text-xs sm:-mx-5 sm:-mb-5">
      <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 font-medium text-muted-foreground select-none hover:text-foreground sm:px-5 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-1.5">
          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />
          <Terminal className="size-3 text-outbound" />
          <span>{t("Uygulanan hesaplama mantığını gör")}</span>
        </span>
        <span className="text-[10px] text-muted-foreground/70 uppercase">{t("denetlendi")}</span>
      </summary>
      <div className="relative mx-4 mb-4 rounded-lg border border-border bg-card p-3 sm:mx-5">
        <pre className="overflow-x-auto pr-20 font-mono text-[11px] leading-relaxed text-foreground/90">{sql}</pre>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(sql);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="absolute top-2.5 right-2.5 flex items-center gap-1 rounded-md border border-border/80 bg-card/90 px-2 py-1 text-[11px] font-mono text-muted-foreground hover:text-foreground backdrop-blur-md cursor-pointer"
        >
          {copied ? <Check className="size-3 text-local" aria-hidden /> : <Copy className="size-3" aria-hidden />}
          {copied ? t("Kopyalandı") : t("Kopyala")}
        </button>
      </div>
    </details>
  );
}
