"use client";

import { BrandMark } from "@/components/brand-mark";
import { ArrowRight, ArrowUpRight, BarChart2, BookOpen, ChevronDown, Columns3, Compass, CornerDownRight, FileSpreadsheet, HardDrive, LayoutDashboard, LayoutTemplate, Loader2, MapPin, MessageSquareText, PanelLeft, Percent, RefreshCw, Search, ShieldCheck, Sigma, Sparkles, Square, Table2, TrendingUp, Trophy, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, checkHealth, toColumnPayload, type ChartKind, type HistoryItem, type SchemaPayload } from "@/lib/api";
import { ask } from "@/lib/ask";
import { generateAutoDashboard } from "@/lib/dashboard-generator";
import { demoGlossary } from "@/lib/demo";
import { loadGlossary, relevantGlossary, saveGlossary, type GlossaryEntry } from "@/lib/glossary";
import { suggestJoinQuestions, suggestQuestions } from "@/lib/data/questions";
import { PRIMARY_TABLE, relationshipPayload } from "@/lib/data/tables";
import { isDateAxis } from "@/lib/data/profile";
import { findValueMisses } from "@/lib/data/value-miss";
import { isEmptyResult } from "@/lib/answer-text";
import { countSharedValues, MAX_SHARED_VALUES, type SharedValues } from "@/lib/data/sample-values";
import { runExplore } from "@/lib/explore";
import { buildHistory, latestAnsweredId, type ContextTurn } from "@/lib/followup";
import { formatBytes, formatInt } from "@/lib/format";
import { watchHealth, type HealthState } from "@/lib/health-watch";
import { outboundLog, totals } from "@/lib/outbound-log";
import { cn } from "@/lib/utils";
import { AnswerCard, type Turn } from "./answer-card";
import { ColumnDrawer } from "./column-drawer";
import { CommandPalette, type Command } from "./command-palette";
import type { WhyContext } from "./why-panel";
import { DatasetPicker } from "./dataset-picker";
import { GlossaryDialog } from "./glossary-dialog";
import { HealthPanel, openFixCount, useHealthReport } from "./health-panel";
import { useOutboundLog, usePins } from "./hooks";
import { pinStore } from "@/lib/pins";
import { OutboundPanel } from "./outbound-panel";
import { Pinboard } from "./pinboard";
import { PreviewTable } from "./preview-table";
import { PrivacyLedger } from "./privacy-ledger";
import { SampleValuesDialog } from "./sample-values-dialog";
import { TablesPanel } from "./tables-panel";
import { SchemaPanel } from "./schema-panel";
import { LangToggle } from "./lang-toggle";
import { ThemeToggle } from "./theme-toggle";
import { useDataset } from "./use-dataset";
import { t } from "@/lib/i18n";
import { rich } from "@/lib/i18n-rich";

type View = "answers" | "board" | "preview" | "columns";
type ChartPref = "auto" | Extract<ChartKind, "bar" | "line" | "donut" | "table">;
/** Takip bağlamı: son yanıt (varsayılan), belirli bir kart ya da bağlamsız. */
type ContextChoice = { mode: "auto" } | { mode: "none" } | { mode: "turn"; id: number };

const HEALTH_MESSAGE: Record<"unreachable" | "unconfigured", string> = {
  unreachable: t("Yanıt motoruna ulaşılamıyor. Verini inceleyebilirsin ama soru soramazsın."),
  unconfigured: t("Yanıt motoru çalışıyor ama yapay zekâ anahtarı tanımlı değil (GEMINI_API_KEY)."),
};

export function Workspace() {
  const { state, load, addFiles, removeTable, reset, setFixes, engine } = useDataset();
  const ready = state.status === "ready" ? state : null;
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [view, setView] = useState<View>("answers");
  const [panelOpen, setPanelOpen] = useState(false);
  /** Telefonda kenar çubuğu tam ekran panel olarak açılır; geniş ekranda her zaman görünür. */
  const [sideOpen, setSideOpen] = useState(false);
  const [sharedValues, setSharedValues] = useState<SharedValues>({});
  const [valuesDialogOpen, setValuesDialogOpen] = useState(false);
  /** Sözlük hangi veri setine aitse onun adıyla tutulur; set değişince depodan yeniden okunur. */
  const [glossaryState, setGlossaryState] = useState<{ dataset: string | null; entries: GlossaryEntry[] }>({ dataset: null, entries: [] });
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [health, setHealth] = useState<HealthState>("checking");
  const [contextChoice, setContextChoice] = useState<ContextChoice>({ mode: "auto" });
  const [exploring, setExploring] = useState(false);
  const [generatingDashboard, setGeneratingDashboard] = useState(false);
  const [selectedTable, setSelectedTable] = useState(PRIMARY_TABLE);
  /** Geniş ekranda kenar çubuğu gizlenebilir; telefonda sideOpen ile tam ekran açılır. */
  const [sideCollapsed, setSideCollapsed] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chartPref, setChartPref] = useState<ChartPref>("auto");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const nextId = useRef(1);
  const stopHealthRef = useRef<(() => void) | null>(null);
  const pendingRef = useRef<{ id: number; question: string; schema: SchemaPayload; history: HistoryItem[] } | null>(null);
  const healthRef = useRef<HealthState>("checking");
  const onHealthRef = useRef<(state: HealthState) => void>(() => {});

  const sharedCount = countSharedValues(sharedValues);
  const datasetName = ready?.profile.name ?? null;
  // Sözlük veri seti adına göre bu tarayıcıda saklanır; veri seti açılınca geri yüklenir (render sırasında, efektsiz).
  if (glossaryState.dataset !== datasetName) {
    setGlossaryState({ dataset: datasetName, entries: datasetName ? loadGlossary(datasetName) : [] });
  }
  const glossary = glossaryState.dataset === datasetName ? glossaryState.entries : [];
  const setGlossary = (next: GlossaryEntry[]) => {
    setGlossaryState({ dataset: datasetName, entries: next });
    if (datasetName) saveGlossary(datasetName, next);
  };
  const readValues = useCallback(
    (table: string, column: string) => engine.current?.distinctValues(table, column, MAX_SHARED_VALUES) ?? Promise.resolve([]),
    [engine],
  );

  const log = useOutboundLog();
  const sent = useMemo(() => totals(log), [log]);
  const { pins, unavailable: pinsUnavailable } = usePins();
  // "Neden değişti?" analizi motoru çağrı anında okur: dosya eklenince motor yenilenir.
  const why = useMemo<WhyContext | undefined>(
    () =>
      ready
        ? {
            tables: ready.tables,
            runner: {
              query: (sql) => requireEngine(engine.current).query(sql),
              parseSql: (sql) => requireEngine(engine.current).parseSql(sql),
              renderSql: (ast) => requireEngine(engine.current).renderSql(ast),
            },
          }
        : undefined,
    [ready, engine],
  );
  const extraTables = useMemo(() => (ready ? ready.tables.filter((t) => t.table !== PRIMARY_TABLE) : []), [ready]);
  const suggestions = useMemo(() => {
    if (!ready) return [];
    const related = new Set(ready.relationships.flatMap((r) => [r.left.table, r.right.table]));
    const join = suggestJoinQuestions(ready.profile.columns, extraTables, related);
    return [...join, ...suggestQuestions(ready.profile.columns, 4 - join.length)];
  }, [ready, extraTables]);
  const totalRows = ready ? ready.tables.reduce((n, t) => n + t.rowCount, 0) : null;
  const totalColumns = ready ? ready.tables.reduce((n, t) => n + t.columns.length, 0) : 0;
  const shownTable = ready?.tables.find((t) => t.table === selectedTable) ?? ready?.profile;
  const getEngine = useCallback(() => engine.current, [engine]);
  const healthOriginal = shownTable ? ready?.originals[shownTable.table] : undefined;
  const dataHealth = useHealthReport(getEngine, healthOriginal);
  const healthFixes = shownTable ? (ready?.fixes[shownTable.table] ?? []) : [];
  const datasetLabel = ready ? ready.profile.name + (extraTables.length ? ` + ${extraTables.map((t) => t.table).join(", ")}` : "") : "";
  const busy = turns.some((t) => t.outcome === null);
  // En yeni rapor en üstte; aynı anda gelen keşif kartları kendi sırasını korur.
  const orderedTurns = useMemo(() => {
    const groups: Turn[][] = [];
    for (const turn of turns) {
      const last = groups.at(-1);
      if (last && turn.batch !== undefined && last[0].batch === turn.batch) last.push(turn);
      else groups.push([turn]);
    }
    return groups.reverse().flat();
  }, [turns]);
  const contextTurns: ContextTurn[] = useMemo(
    () => turns.map((t) => ({ id: t.id, question: t.question, parentId: t.parentId, sql: t.outcome?.kind === "answer" ? t.outcome.sql : undefined })),
    [turns],
  );
  const autoContextId = useMemo(
    () => latestAnsweredId(contextTurns.filter((t) => turns.find((x) => x.id === t.id)?.origin !== "explore")),
    [contextTurns, turns],
  );
  const contextId = contextChoice.mode === "none" ? null : contextChoice.mode === "turn" ? contextChoice.id : autoContextId;
  const contextQuestion = contextId === null ? null : (turns.find((t) => t.id === contextId)?.question ?? null);
  const inputLocked = health === "unreachable" || health === "unconfigured";
  // Soru çubuğundaki iddia yazılan soruya göre güncellenir: yalnızca soruda geçen terimler gider.
  const questionTerms = relevantGlossary(glossary, question, buildHistory(contextTurns, contextId)).length;


  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!sideOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSideOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sideOpen]);

  const refreshHealth = useCallback(() => {
    stopHealthRef.current?.();
    stopHealthRef.current = watchHealth(checkHealth, (state) => onHealthRef.current(state));
  }, []);

  const updateTurn = (id: number, patch: Partial<Turn>) => setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  useEffect(() => {
    onHealthRef.current = (state) => {
      healthRef.current = state;
      setHealth(state);
      const pending = pendingRef.current;
      if (!pending) return;
      if (state === "ok") {
        pendingRef.current = null;
        void runTurn(pending.id, pending.question, pending.schema, pending.history);
      } else if (state === "unreachable" || state === "unconfigured") {
        pendingRef.current = null;
        updateTurn(pending.id, {
          step: null,
          outcome: { kind: "failed", message: t("Yanıt motoruna ulaşılamadı; soru gönderilmedi. Sunucu hazır olunca yeniden sorabilirsin.") },
        });
      }
    };
  });

  // Pano oturuma aittir: önceki ziyaretten ya da başka bir veri setinden kalan analizler gösterilmez.
  useEffect(() => {
    void pinStore.clear().catch(() => {});
  }, []);

  useEffect(() => {
    refreshHealth();
    return () => stopHealthRef.current?.();
  }, [refreshHealth]);

  // En yeni rapor en üstte: yeni soru gelince rapor listesinin başına kaydır.
  // Bekleyen kart kısa olduğundan sayfa ilk seferde sona dek kayamayabilir; cevap gelince bir kez daha hizalanır.
  const newestAnswered = turns.at(-1)?.outcome != null;
  useEffect(() => {
    if (!turns.length) return;
    const id = requestAnimationFrame(() => threadEndRef.current?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(id);
  }, [turns.length, newestAnswered]);

  function closeDataset() {
    abortRef.current?.abort();
    pendingRef.current = null;
    setTurns([]);
    setSideOpen(false);
    setView("answers");
    setQuestion("");
    void pinStore.clear().catch(() => {});
    outboundLog.clear();
    setSharedValues({});
    setContextChoice({ mode: "auto" });
    setSelectedTable(PRIMARY_TABLE);
    setDrawerOpen(false);
    void reset();
  }

  function stop() {
    const pending = pendingRef.current;
    if (pending) {
      pendingRef.current = null;
      updateTurn(pending.id, { step: null, outcome: { kind: "failed", message: t("Soru durduruldu.") } });
      return;
    }
    abortRef.current?.abort();
  }

  async function runTurn(id: number, q: string, schema: SchemaPayload, history: HistoryItem[]) {
    const current = engine.current;
    if (!current) {
      updateTurn(id, { step: null, outcome: { kind: "failed", message: t("Veri seti kapatıldığı için soru gönderilmedi.") } });
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    updateTurn(id, { step: { kind: "writing" } });
    try {
      let outcome = await ask(current, q, schema, (step) => updateTurn(id, { step }), controller.signal, history);
      if (outcome.kind === "answer" && isEmptyResult(outcome.result) && ready && outcome.usesData !== false) {
        // Boş sonuç: filtre değerleri verideki yazımla tutuyor mu, tarayıcıda yerel veriyle bakılır (modele bir şey gitmez).
        const misses = await findValueMisses(current, outcome.sql, ready.tables).catch(() => []);
        if (misses.length) outcome = { ...outcome, valueMisses: misses };
      }
      updateTurn(id, { outcome, step: null });
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === "AbortError";
      const message = aborted ? t("Soru durduruldu.") : err instanceof ApiError ? err.message : t("Beklenmeyen bir hata oluştu.");
      updateTurn(id, { outcome: { kind: "failed", message }, step: null });
      if (err instanceof ApiError && err.status === 0) refreshHealth();
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function submit(text: string) {
    // @sütun etiketleri yalnızca yazarken yardımcı; modele sütunun düz adı gider.
    const q = text.replace(/@([^\s@]+)/g, "$1").trim();
    if (q.length < 2 || busy || !ready || !engine.current || inputLocked) return;

    const id = nextId.current++;
    const history = buildHistory(contextTurns, contextId);
    const schema: SchemaPayload = {
      columns: toColumnPayload(ready.profile.columns, sharedValues),
      tables: extraTables.map((t) => ({ name: t.table, columns: toColumnPayload(t.columns, sharedValues, `${t.table}.`) })),
      relationships: relationshipPayload(ready.relationships),
      glossary: relevantGlossary(glossary, q, history),
    };
    const waking = healthRef.current === "waking";
    const parentId = history.length ? (contextId ?? undefined) : undefined;
    const preferredChart = chartPref === "auto" ? undefined : chartPref;
    setTurns((all) => [...all, { id, question: q, parentId, preferredChart, step: { kind: waking ? "waiting" : "writing" }, outcome: null }]);
    setSideOpen(false);
    setQuestion("");
    setView("answers");
    setContextChoice({ mode: "auto" });

    if (waking) {
      pendingRef.current = { id, question: q, schema, history };
      return;
    }
    void runTurn(id, q, schema, history);
  }

  /**
   * Boş sonuçta kullanıcının onayıyla yeniden sorma: tutmayan filtre sütunlarının değerleri modele gönderilir.
   * Sütunun tüm değerleri (az kategorili) paylaşım paneline de kalıcı eklenir; çok kategorili sütunda yalnız benzer
   * değerler, yalnız bu istek için gider. Aynı kart, aynı takip bağlamıyla yeniden çalışır.
   */
  function retryWithValues(id: number) {
    const turn = turns.find((x) => x.id === id);
    const current = engine.current;
    if (!turn || !ready || !current || busy || turn.outcome?.kind !== "answer" || !turn.outcome.valueMisses?.length) return;
    const extra: SharedValues = {};
    const persist: SharedValues = {};
    for (const m of turn.outcome.valueMisses) {
      if (!m.candidates.length) continue;
      const key = m.table === PRIMARY_TABLE ? m.column : `${m.table}.${m.column}`;
      extra[key] = [...new Set([...(extra[key] ?? []), ...m.candidates])].slice(0, MAX_SHARED_VALUES);
      if (m.complete) persist[key] = m.candidates;
    }
    if (!Object.keys(extra).length) return;
    const shared = { ...sharedValues, ...extra };
    if (Object.keys(persist).length) setSharedValues((s) => ({ ...s, ...persist }));
    const history = buildHistory(contextTurns, turn.parentId ?? null);
    const schema: SchemaPayload = {
      columns: toColumnPayload(ready.profile.columns, shared),
      tables: extraTables.map((x) => ({ name: x.table, columns: toColumnPayload(x.columns, shared, `${x.table}.`) })),
      relationships: relationshipPayload(ready.relationships),
      glossary: relevantGlossary(glossary, turn.question, history),
    };
    updateTurn(id, { outcome: null, step: { kind: "writing" } });
    void runTurn(id, turn.question, schema, history);
  }

  async function explore() {
    const current = engine.current;
    if (!ready || !current || exploring) return;
    setSideOpen(false);
    setExploring(true);
    setView("answers");
    try {
      const insights = await runExplore(current, ready.profile);
      if (engine.current !== current) return;
      const batch = nextId.current;
      const newTurns: Turn[] = insights.map((insight) => ({
        id: nextId.current++,
        batch,
        question: insight.title,
        origin: "explore",
        step: null,
        outcome: {
          kind: "answer",
          sql: insight.sql,
          explanation: insight.headline,
          chart: insight.chart,
          limited: false,
          result: insight.result,
          repairs: 0,
          totalMs: insight.ms,
        },
      }));
      setTurns((all) => [...all, ...newTurns]);
    } finally {
      setExploring(false);
    }
  }

  /** 🌟 AI Otomatik Dashboard Üretici: Tek tıkla 4 KPI & Trend grafiğini panoya dizer */
  async function triggerAutoDashboard() {
    const current = engine.current;
    if (!ready || !current || generatingDashboard) return;
    setSideOpen(false);
    setGeneratingDashboard(true);
    try {
      await generateAutoDashboard(current, ready.profile);
      setView("board");
    } finally {
      setGeneratingDashboard(false);
    }
  }

  function continueFrom(id: number) {
    setContextChoice({ mode: "turn", id });
    setView("answers");
    inputRef.current?.focus();
  }

  const isDesktop = () => typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches;
  function toggleSide() {
    if (isDesktop()) setSideCollapsed((c) => !c);
    else setSideOpen((o) => !o);
  }
  function go(next: View) {
    setView(next);
    setSideOpen(false);
  }
  function insertColumn(name: string) {
    setView("answers");
    setQuestion((q) => `${q}${q && !q.endsWith(" ") ? " " : ""}@${name} `);
    setDrawerOpen(false);
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }

  const logo = (
    <button
      type="button"
      onClick={closeDataset}
      className="flex shrink-0 items-center gap-2 rounded-md transition-opacity hover:opacity-85"
      aria-label={t("InsightFlow, başa dön")}
    >
      <BrandMark className="size-7 shrink-0 text-foreground" />
      <span className="hidden flex-col items-start leading-none sm:flex">
        <span className="text-[15px] font-semibold tracking-tight text-foreground">InsightFlow</span>
        <span className="mt-1 text-[11px] font-medium text-muted-foreground">
          {t("Veri kalır,")} <span className="text-primary">{t("içgörü akar.")}</span>
        </span>
      </span>
    </button>
  );

  const header = (
    <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        {ready && (
          <button
            type="button"
            onClick={toggleSide}
            aria-expanded={sideOpen}
            aria-controls="workspace-side"
            aria-label={t("Menüyü aç/kapat")}
            className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <PanelLeft className="size-4" aria-hidden />
          </button>
        )}
        {logo}

        {ready && (
          <>
            <span className="hidden h-4 w-px bg-border sm:block" aria-hidden />
            <div className="hidden min-w-0 items-center gap-2 rounded-md border border-border bg-muted/60 px-2.5 py-1.5 text-xs font-medium text-foreground sm:flex">
              <FileSpreadsheet className="size-3.5 shrink-0 text-outbound" aria-hidden />
              <span className="max-w-[110px] truncate sm:max-w-[220px]" title={ready.profile.name}>{ready.profile.name}</span>
              {extraTables.length > 0 && (
                <span className="shrink-0 rounded bg-outbound-soft px-1.5 font-mono text-[10px] font-semibold text-outbound">
                  {t("+{n} tablo", { n: extraTables.length })}
                </span>
              )}
              <span className="hidden text-[11px] text-muted-foreground tabular lg:inline">
                • {t("{n} sütun", { n: formatInt(totalColumns) })} • {formatBytes(ready.sizeBytes)}
              </span>
              <button
                type="button"
                onClick={closeDataset}
                className="-mr-1 grid size-5 shrink-0 place-items-center rounded text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                title={t("Veri setini kapat ve ana ekrana dön")}
                aria-label={t("Veri setini kapat ve ana ekrana dön")}
              >
                <X className="size-3" aria-hidden />
              </button>
            </div>
          </>
        )}
      </div>

      {ready && (
        <div className="mx-2 hidden max-w-xs flex-1 md:flex">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex w-full items-center justify-between rounded-md border border-border bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-input hover:bg-muted"
          >
            <span className="flex items-center gap-2">
              <Search className="size-3.5" aria-hidden />
              {t("Hızlı komut ara…")}
            </span>
            <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium">Ctrl K</kbd>
          </button>
        </div>
      )}

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {ready && (
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label={t("Hızlı komut")}
            className="grid size-8 place-items-center rounded-md border border-border text-muted-foreground hover:bg-muted md:hidden"
          >
            <Search className="size-4" aria-hidden />
          </button>
        )}
        <PrivacyLedger rowCount={totalRows} sent={sent} onOpen={() => setPanelOpen(true)} />
        {ready && (
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            aria-expanded={drawerOpen}
            aria-label={t("Sütunlar")}
            className={cn(
              "hidden items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors sm:flex",
              drawerOpen ? "border-outbound/50 bg-outbound-soft text-outbound" : "border-border bg-card text-foreground hover:bg-muted",
            )}
          >
            <Columns3 className="size-3.5 text-muted-foreground" aria-hidden />
            <span className="hidden lg:inline">{t("Sütunlar")}</span>
            <span className="rounded bg-muted px-1.5 font-mono text-[11px] text-muted-foreground">{totalColumns}</span>
          </button>
        )}
        <LangToggle />
        <ThemeToggle />
      </div>
    </header>
  );

  const panel = (
    <OutboundPanel open={panelOpen} onClose={() => setPanelOpen(false)} entries={log} rowCount={totalRows} />
  );

  if (!ready) {
    return (
      <div className="flex min-h-screen flex-col bg-background selection:bg-outbound/20">
        {header}
        <main className="flex-1 overflow-y-auto">
          <DatasetPicker
            onFiles={(entries) => void load(entries)}
            loadingName={state.status === "loading" ? state.name : null}
            download={state.status === "loading" ? state.download : undefined}
            error={state.status === "error" ? state.message : null}
          />
        </main>
        {panel}
      </div>
    );
  }

  const openFixes = openFixCount(dataHealth, healthFixes);
  const previewResult = ready.previews[shownTable?.table ?? PRIMARY_TABLE] ?? ready.preview;
  const timeColumn = ready.profile.columns.find((c) => isDateAxis(c) && c.min && c.max);
  const timeRange = timeColumn ? `${timeColumn.min!.slice(0, 10)} – ${timeColumn.max!.slice(0, 10)}` : null;

  const navGroups: { title: string; items: { key: View; label: string; icon: typeof Compass; badge?: string; warn?: boolean }[] }[] = [
    {
      title: t("Çalışma alanı"),
      items: [
        { key: "answers", label: t("Soru & Analiz"), icon: MessageSquareText, badge: turns.length ? `${turns.length}` : undefined },
        { key: "board", label: t("Pano"), icon: LayoutDashboard, badge: pins?.length ? `${pins.length}` : undefined },
        { key: "preview", label: t("Veri Tablosu"), icon: Table2, badge: formatInt(shownTable?.rowCount ?? ready.profile.rowCount) },
      ],
    },
    {
      title: t("Veri yönetimi"),
      items: [{ key: "columns", label: t("Sütunlar & Veri Sağlığı"), icon: ShieldCheck, badge: openFixes ? `${openFixes}` : undefined, warn: openFixes > 0 }],
    },
  ];

  const commands: Command[] = [
    { id: "go-answers", group: t("Sayfalar"), label: t("Soru & Analiz"), run: () => go("answers") },
    { id: "go-board", group: t("Sayfalar"), label: t("Pano"), run: () => go("board") },
    { id: "go-preview", group: t("Sayfalar"), label: t("Veri Tablosu"), run: () => go("preview") },
    { id: "go-columns", group: t("Sayfalar"), label: t("Sütunlar & Veri Sağlığı"), run: () => go("columns") },
    { id: "auto-board", group: t("Eylemler"), label: t("Otomatik pano hazırla"), hint: t("model yok"), run: () => void triggerAutoDashboard() },
    { id: "explore", group: t("Eylemler"), label: t("Veriyi otomatik keşfet"), hint: t("model yok"), run: () => void explore() },
    { id: "drawer", group: t("Eylemler"), label: t("Sütun çekmecesini aç"), run: () => setDrawerOpen(true) },
    { id: "glossary", group: t("Eylemler"), label: t("Sözlüğü aç"), run: () => setGlossaryOpen(true) },
    { id: "values", group: t("Eylemler"), label: t("Örnek değer paylaş"), run: () => setValuesDialogOpen(true) },
    { id: "outbound", group: t("Eylemler"), label: t("Modele gidenleri gör"), run: () => setPanelOpen(true) },
    ...suggestions.map((q, i) => ({ id: `q-${i}`, group: t("Önerilen sorular"), label: q, hint: t("sor"), run: () => submit(q) })),
  ];

  const chartPrefs: [ChartPref, string][] = [
    ["auto", t("Otomatik")],
    ["line", t("Çizgi grafik")],
    ["bar", t("Sütun grafik")],
    ["donut", t("Pasta grafik")],
    ["table", t("Tablo")],
  ];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background selection:bg-outbound/20">
      {header}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Telefonda menü açıkken arka planı karart */}
        {sideOpen && <div className="fixed inset-0 top-14 z-40 bg-slate-900/30 md:hidden" onClick={() => setSideOpen(false)} aria-hidden />}

        <aside
          id="workspace-side"
          aria-label={t("Gezinme")}
          className={cn(
            "flex w-[232px] shrink-0 flex-col justify-between border-r border-border bg-card",
            sideOpen ? "fixed inset-y-0 top-14 left-0 z-50 flex shadow-xl" : "hidden",
            !sideCollapsed && "md:static md:z-auto md:flex md:shadow-none",
          )}
        >
          <div className="flex flex-col gap-5 overflow-y-auto p-3">
            {navGroups.map((g) => (
              <nav key={g.title} aria-label={g.title}>
                <p className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{g.title}</p>
                <div className="flex flex-col gap-0.5">
                  {g.items.map((it) => (
                    <button
                      key={it.key}
                      type="button"
                      aria-label={it.label}
                      aria-current={view === it.key ? "page" : undefined}
                      onClick={() => go(it.key)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors",
                        view === it.key ? "bg-outbound-soft text-outbound" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <it.icon className="size-4 shrink-0" aria-hidden />
                        <span className="truncate">{it.label}</span>
                      </span>
                      {it.badge && (
                        <span
                          className={cn(
                            "shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] tabular",
                            it.warn ? "bg-warn-soft font-medium text-warn" : "text-muted-foreground",
                          )}
                        >
                          {it.badge}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </nav>
            ))}

            <div>
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{t("Hızlı eylemler")}</p>
              <div className="flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => void triggerAutoDashboard()}
                  disabled={generatingDashboard}
                  className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
                >
                  {generatingDashboard ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <LayoutTemplate className="size-4" aria-hidden />}
                  {generatingDashboard ? t("Pano hazırlanıyor…") : t("Otomatik pano hazırla")}
                </button>
                <button
                  type="button"
                  onClick={() => void explore()}
                  disabled={exploring}
                  className="flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-60"
                >
                  {exploring ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Compass className="size-4" aria-hidden />}
                  {exploring ? t("Analiz Ediliyor…") : t("Veriyi Otomatik Keşfet")}
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-border bg-muted/40 p-3">
            <div className="rounded-md border border-border bg-card p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  <HardDrive className="size-3.5 text-local" aria-hidden />
                  {t("Yerel bellek")}
                </span>
                <span className="size-2 rounded-full bg-local" aria-hidden />
              </div>
              <p className="text-xs font-medium text-foreground tabular">
                {t("{rows} satır • {cols} sütun", { rows: formatInt(totalRows ?? 0), cols: formatInt(totalColumns) })}
              </p>
              <p className="mt-0.5 text-[11px] text-local">{t("Tamamı bu tarayıcıda")}</p>
            </div>
          </div>
        </aside>

        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* SORU & ANALİZ */}
          {view === "answers" && (
            <section className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
              <div className="mx-auto w-full max-w-[780px]">
                <div className="mb-5">
                  <p className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground/80">{datasetLabel}</span>
                    <span aria-hidden>•</span>
                    <span className="tabular">{t("{n} kayıt", { n: formatInt(ready.profile.rowCount) })}</span>
                    {timeRange && (
                      <>
                        <span aria-hidden>•</span>
                        <span className="tabular">{timeRange}</span>
                      </>
                    )}
                    <span aria-hidden>•</span>
                    <span className="font-medium text-local">{t("Tarayıcıda hazır")}</span>
                  </p>
                  <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-[26px]">
                    {t("Bu veride neyi incelemek istersin?")}
                  </h1>
                </div>

                {health === "waking" && (
                  <div role="status" className="mb-3 flex items-center gap-3 rounded-lg border border-outbound/30 bg-outbound-soft/60 px-4 py-2.5 text-xs text-muted-foreground">
                    <Loader2 className="size-4 shrink-0 animate-spin text-outbound" aria-hidden />
                    <span>
                      <strong className="font-semibold text-foreground">{t("Yanıt motoru hazırlanıyor…")}</strong> {t("Sunucu uyanınca sorunuz otomatik işlenecek.")}
                    </span>
                  </div>
                )}
                {(health === "unreachable" || health === "unconfigured") && (
                  <div role="alert" className="mb-3 flex items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
                    <span>{HEALTH_MESSAGE[health]}</span>
                    <button
                      type="button"
                      onClick={refreshHealth}
                      className="ml-auto flex shrink-0 items-center gap-1.5 rounded-md border border-destructive/30 bg-card px-2 py-1 text-xs text-destructive hover:bg-destructive/20"
                    >
                      <RefreshCw className="size-3" aria-hidden />
                      {t("Tekrar Dene")}
                    </button>
                  </div>
                )}

                {/* Soru kutusu */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submit(question);
                  }}
                  className={cn(
                    "surface mb-5 rounded-xl transition-shadow focus-within:border-outbound focus-within:ring-2 focus-within:ring-outbound/15",
                    inputLocked && "opacity-60",
                  )}
                >
                  {contextQuestion && !inputLocked && (
                    <div className="flex min-w-0 items-center gap-1.5 px-4 pt-3 text-[11px] text-muted-foreground">
                      <CornerDownRight className="size-3 shrink-0 text-outbound" aria-hidden />
                      <span className="shrink-0">{t("Önceki soruyla bağlantılı:")}</span>
                      <span className="truncate font-semibold text-foreground" title={contextQuestion}>
                        &ldquo;{contextQuestion}&rdquo;
                      </span>
                      <button
                        type="button"
                        onClick={() => setContextChoice({ mode: "none" })}
                        className="ml-1 grid size-4 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label={t("Önceki soruyla bağlantıyı kaldır")}
                      >
                        <X className="size-2.5" aria-hidden />
                      </button>
                    </div>
                  )}
                  <label htmlFor="question" className="sr-only">
                    {t("Verinize soru sorun")}
                  </label>
                  <textarea
                    id="question"
                    ref={inputRef}
                    rows={2}
                    maxLength={500}
                    value={question}
                    disabled={inputLocked}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void submit(question);
                      }
                    }}
                    placeholder={t("Soru yaz veya @ ile sütun seç… (Örn: Aylara göre toplam tutar nasıl değişti?)")}
                    className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-muted/40 px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <MenuButton
                        label={
                          <>
                            <span className="font-mono font-semibold text-outbound">@</span>
                            {t("Sütun ekle")}
                          </>
                        }
                        menuLabel={t("Sütun ekle")}
                      >
                        {(close) =>
                          ready.tables.map((tb) => (
                            <div key={tb.table}>
                              {ready.tables.length > 1 && (
                                <p className="px-2 pt-1.5 pb-1 font-mono text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">{tb.table}</p>
                              )}
                              {tb.columns.map((c) => (
                                <button
                                  key={c.name}
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    close();
                                    insertColumn(c.name);
                                  }}
                                  className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left text-xs outline-none hover:bg-muted focus-visible:bg-muted"
                                >
                                  <span className="truncate font-mono font-medium text-foreground">@{c.name}</span>
                                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{c.type.toLowerCase().replace(/\(.*\)/, "")}</span>
                                </button>
                              ))}
                            </div>
                          ))
                        }
                      </MenuButton>
                      <MenuButton
                        label={
                          <>
                            <BarChart2 className="size-3.5 text-muted-foreground" aria-hidden />
                            {t("Görünüm: {v}", { v: chartPrefs.find(([k]) => k === chartPref)![1] })}
                          </>
                        }
                        menuLabel={t("Görünüm tercihi")}
                        narrow
                      >
                        {(close) =>
                          chartPrefs.map(([k, label]) => (
                            <button
                              key={k}
                              type="button"
                              role="menuitemradio"
                              aria-checked={chartPref === k}
                              onClick={() => {
                                setChartPref(k);
                                close();
                              }}
                              className={cn(
                                "flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs outline-none hover:bg-muted focus-visible:bg-muted",
                                chartPref === k ? "font-semibold text-outbound" : "text-foreground",
                              )}
                            >
                              {label}
                              {k === "auto" && <span className="text-[10px] font-normal text-muted-foreground">{t("önerilen")}</span>}
                            </button>
                          ))
                        }
                      </MenuButton>
                    </div>

                    {busy ? (
                      <button
                        type="button"
                        onClick={stop}
                        className="flex items-center gap-1.5 rounded-md bg-destructive px-4 py-1.5 text-xs font-medium text-white shadow-xs transition-opacity hover:opacity-90"
                        aria-label={t("Soruyu durdur")}
                      >
                        <Square className="size-3 fill-current" aria-hidden />
                        {t("Durdur")}
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={question.trim().length < 2 || inputLocked}
                        className="flex items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-40"
                        aria-label={t("Soruyu gönder")}
                      >
                        {t("Analiz et")}
                        <ArrowRight className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-xl border-t border-border/70 px-4 py-2 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="size-3.5 shrink-0 text-local" aria-hidden />
                      <span>
                        {questionTerms > 0
                          ? rich("Yapay zekâya yalnızca {schema} ve {terms} gider. Ham veri cihazınızda kalır.", {
                              schema: <span className="font-semibold text-outbound">{t("{n} sütun şeması", { n: totalColumns })}</span>,
                              terms: <span className="font-semibold text-outbound">{t("{n} sözlük tanımı", { n: questionTerms })}</span>,
                            })
                          : rich("Yapay zekâya yalnızca {schema} gider. Ham veri cihazınızda kalır.", {
                              schema: <span className="font-semibold text-outbound">{t("{n} sütun şeması", { n: totalColumns })}</span>,
                            })}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <button type="button" onClick={() => setGlossaryOpen(true)} className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline">
                        <BookOpen className="size-3" aria-hidden />
                        {glossary.length > 0 ? t("Sözlük ({n})", { n: glossary.length }) : t("Sözlük")}
                      </button>
                      <span aria-hidden>•</span>
                      <button type="button" onClick={() => setValuesDialogOpen(true)} className="underline-offset-2 hover:text-foreground hover:underline">
                        {sharedCount > 0 ? t("{n} Örnek Değer", { n: sharedCount }) : t("Örnek Değer Paylaş")}
                      </button>
                      <span aria-hidden>•</span>
                      <button type="button" onClick={() => setPanelOpen(true)} className="underline-offset-2 hover:text-foreground hover:underline">
                        {t("Gidenleri Gör")}
                      </button>
                    </span>
                  </div>
                </form>

                {/* Başlangıç kartları: verinin profilinden üretilen sorular + model kullanmayan iki eylem.
                    Soru sorulduktan sonra tek sıralık düğmelere küçülür; raporlar yukarıda kalsın. */}
                {turns.length === 0 ? (
                  <section aria-label={t("Önerilen Sorular")} className="mb-7 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                    {suggestions.map((q) => (
                      <StarterCard key={q} label={q} kicker={t("Önerilen soru")} icon={suggestionIcon(q)} disabled={busy || inputLocked} onClick={() => void submit(q)} />
                    ))}
                    <StarterCard
                      label={exploring ? t("Analiz Ediliyor…") : t("Veriyi Otomatik Keşfet")}
                      kicker={t("Model kullanmadan")}
                      icon={exploring ? Loader2 : Compass}
                      local
                      disabled={exploring}
                      onClick={() => void explore()}
                    />
                    <StarterCard
                      label={generatingDashboard ? t("Pano hazırlanıyor…") : t("Otomatik pano hazırla")}
                      kicker={t("Model kullanmadan")}
                      icon={generatingDashboard ? Loader2 : LayoutTemplate}
                      local
                      disabled={generatingDashboard}
                      onClick={() => void triggerAutoDashboard()}
                    />
                  </section>
                ) : (
                  <section aria-label={t("Önerilen Sorular")} className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
                    {suggestions.map((q) => (
                      <button
                        key={q}
                        type="button"
                        aria-label={q}
                        disabled={busy || inputLocked}
                        onClick={() => void submit(q)}
                        className="flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-outbound hover:text-outbound disabled:opacity-50"
                      >
                        {(() => {
                          const Icon = suggestionIcon(q);
                          return <Icon className="size-3 text-outbound" aria-hidden />;
                        })()}
                        {q}
                      </button>
                    ))}
                  </section>
                )}

                <div ref={threadEndRef} className="flex scroll-mt-6 flex-col gap-6 pb-10">
                  {orderedTurns.map((turn) => (
                    <AnswerCard
                      key={turn.id}
                      turn={turn}
                      datasetName={datasetLabel}
                      tableNames={extraTables.map((x) => x.table)}
                      why={why}
                      onStop={stop}
                      onContinue={continueFrom}
                      onRetryWithValues={busy ? undefined : retryWithValues}
                      isContext={turn.id === contextId}
                      parentQuestion={turn.parentId === undefined ? undefined : turns.find((p) => p.id === turn.parentId)?.question}
                    />
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* PANO */}
          {view === "board" && (
            <section className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
                <PageTitle icon={LayoutDashboard} title={t("Pano")} subtitle={t("Sabitlediğin analizler ve otomatik pano grafikleri")}>
                  <button
                    type="button"
                    onClick={() => void triggerAutoDashboard()}
                    disabled={generatingDashboard}
                    className="flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-60"
                  >
                    {generatingDashboard ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <LayoutTemplate className="size-3.5" aria-hidden />}
                    {generatingDashboard ? t("Pano hazırlanıyor…") : t("Otomatik pano hazırla")}
                  </button>
                </PageTitle>
                <Pinboard pins={pins} unavailable={pinsUnavailable} />
              </div>
            </section>
          )}

          {/* VERİ TABLOSU */}
          {view === "preview" && (
            <section className="flex min-h-0 flex-1 flex-col p-4 sm:p-6">
              <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col">
                <PageTitle
                  icon={Table2}
                  title={t("Veri Tablosu")}
                  subtitle={`${shownTable?.table} • ${t("ilk {shown} / {total} satır", {
                    shown: formatInt(previewResult.rows.length),
                    total: formatInt(shownTable?.rowCount ?? ready.profile.rowCount),
                  })}`}
                >
                  {ready.tables.length > 1 && (
                    <select
                      value={shownTable?.table ?? PRIMARY_TABLE}
                      onChange={(e) => setSelectedTable(e.target.value)}
                      aria-label={t("Gösterilecek tablo")}
                      className="rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground outline-none focus:border-outbound"
                    >
                      {ready.tables.map((tb) => (
                        <option key={tb.table} value={tb.table}>
                          {tb.table}
                        </option>
                      ))}
                    </select>
                  )}
                </PageTitle>
                <div className="surface mt-4 min-h-0 flex-1 overflow-hidden rounded-xl">
                  <PreviewTable key={shownTable?.table} result={previewResult} columns={(shownTable ?? ready.profile).columns} className="h-full" />
                </div>
              </div>
            </section>
          )}

          {/* SÜTUNLAR & VERİ SAĞLIĞI */}
          {view === "columns" && (
            <section className="flex-1 overflow-y-auto p-4 sm:p-6">
              <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
                <PageTitle icon={ShieldCheck} title={t("Sütunlar & Veri Sağlığı")} subtitle={t("Tablolar, sütun profili ve tek tıkla düzeltilebilen veri sorunları")} />
                {ready.addError && (
                  <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                    {ready.addError}
                  </p>
                )}
                <div className="grid items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
                  <div className="surface flex flex-col gap-5 rounded-xl p-4">
                    <TablesPanel
                      tables={ready.tables}
                      relationships={ready.relationships}
                      selected={shownTable?.table ?? PRIMARY_TABLE}
                      onSelect={setSelectedTable}
                      onAddFiles={(files) => void addFiles(files)}
                      onRemove={(table) => {
                        if (selectedTable === table) setSelectedTable(PRIMARY_TABLE);
                        setSharedValues((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith(`${table}.`))));
                        void removeTable(table);
                      }}
                      reloading={ready.reloading}
                      error={ready.addError}
                    />
                    <div className="border-t border-border pt-4">
                      <SchemaPanel profile={shownTable ?? ready.profile} />
                    </div>
                  </div>
                  <div className="min-w-0">
                    {shownTable && healthOriginal && (
                      <HealthPanel
                        state={dataHealth}
                        original={healthOriginal}
                        current={shownTable}
                        applied={healthFixes}
                        busy={ready.reloading}
                        onChange={(fixes) => {
                          const table = shownTable.table;
                          // Paylaşılan örnek değerler eski yazımları içerebilir; o tablonunkiler yeniden onaylanmalı.
                          setSharedValues((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith(`${table}.`))));
                          void setFixes(table, fixes);
                        }}
                      />
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          <ColumnDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} tables={ready.tables} onInsert={insertColumn} />
        </main>
      </div>

      {panel}
      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} commands={commands} />}
      <GlossaryDialog
        open={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        entries={glossary}
        onChange={setGlossary}
        suggestions={demoGlossary(ready.profile.name)}
        schema={{
          columns: toColumnPayload(ready.profile.columns, sharedValues),
          tables: extraTables.map((x) => ({ name: x.table, columns: toColumnPayload(x.columns, sharedValues, `${x.table}.`) })),
        }}
      />
      <SampleValuesDialog
        open={valuesDialogOpen}
        onClose={() => setValuesDialogOpen(false)}
        tables={ready.tables}
        shared={sharedValues}
        onChange={setSharedValues}
        readValues={readValues}
      />
    </div>
  );
}

function StarterCard({
  label,
  kicker,
  icon: Icon,
  local = false,
  disabled,
  onClick,
}: {
  label: string;
  kicker: string;
  icon: typeof Compass;
  local?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="surface surface-hover group rounded-lg p-3.5 text-left disabled:opacity-60">
      <span className={cn("mb-1.5 flex items-center justify-between text-xs font-medium", local ? "text-local" : "text-outbound")}>
        <span className="flex items-center gap-1.5">
          <Icon className={cn("size-3.5", Icon === Loader2 && "animate-spin")} aria-hidden />
          {kicker}
        </span>
        <ArrowUpRight className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
      </span>
      <span className="block text-xs leading-snug font-semibold text-foreground">{label}</span>
    </button>
  );
}

/** Önerilen sorunun türünü ikonla gösterir: zaman serisi, oran, konum, sıralama, ortalama. */
function suggestionIcon(question: string): typeof Compass {
  const q = question.toLocaleLowerCase("tr-TR");
  if (/\b(ay|aylar|aylara|aylık|yıl|hafta|zaman|değiş|trend|month|monthly|year|week|over time|chang)/.test(q)) return TrendingUp;
  if (/(oran|yüzde|%|\brate\b|ratio|percent)/.test(q)) return Percent;
  if (/(şehir|sehir|bölge|bolge|ülke|ulke|city|region|country|state)/.test(q)) return MapPin;
  if (/(en yüksek|en çok|en fazla|en düşük|highest|most|top|lowest)/.test(q)) return Trophy;
  if (/(ortalama|average|mean|toplam|total|sum)/.test(q)) return Sigma;
  return Sparkles;
}

function PageTitle({ title, subtitle, icon: Icon, children }: { title: string; subtitle?: string; icon?: typeof Compass; children?: React.ReactNode }) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-outbound/20 bg-outbound-soft text-outbound" aria-hidden>
            <Icon className="size-5" />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
          {subtitle && <p className="mt-0.5 truncate text-xs text-muted-foreground tabular">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

/** Soru kutusu araç çubuğundaki açılır menüler: dışarı tıklama ve Esc kapatır, oklar gezdirir. */
function MenuButton({
  label,
  menuLabel,
  narrow = false,
  children,
}: {
  label: React.ReactNode;
  menuLabel: string;
  narrow?: boolean;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLButtonElement>('[role^="menuitem"]')?.focus();
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  function onKey(e: React.KeyboardEvent) {
    const items = [...(rootRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={open ? onKey : undefined}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
      >
        {label}
        <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={menuLabel}
          className={cn("menu-surface absolute top-full left-0 z-40 mt-1.5 max-h-64 overflow-y-auto rounded-lg p-1", narrow ? "w-48" : "w-64")}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

function requireEngine<T>(engine: T | null): T {
  if (!engine) throw new Error(t("Veri motoru hazır değil."));
  return engine;
}
