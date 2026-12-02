"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { DataEngine, EngineProgress, TableInput } from "@/lib/data/engine";
import { buildCleanSql, type FixableIssue } from "@/lib/data/health";
import { MAX_EXTRA_TABLES, MIN_COVERAGE, PRIMARY_TABLE, relationshipCandidates, tableNameFromFile, type Relationship } from "@/lib/data/tables";
import type { QueryResult, TableProfile } from "@/lib/data/types";
import { t } from "@/lib/i18n";
import { UNSUPPORTED_MARK } from "@/lib/data/types";

export interface ReadyDataset {
  status: "ready";
  /** Ana tablo (`data`). */
  profile: TableProfile;
  /** Ana tablo dahil tüm tablolar, ekleme sırasıyla. */
  tables: TableProfile[];
  relationships: Relationship[];
  previews: Record<string, QueryResult>;
  /** Ana tablonun önizlemesi (geriye uyumluluk). */
  preview: QueryResult;
  sizeBytes: number;
  /** Son dosya ekleme denemesinin hatası; veri seti önceki hâliyle çalışmaya devam eder. */
  addError: string | null;
  /** Dosya eklenirken/çıkarılırken ya da düzeltme uygulanırken motor meşgul. */
  reloading: boolean;
  /** Tabloların yüklendiği andaki (temizlenmemiş) profilleri; Veri Sağlığı taraması bunlara göre yapılır. */
  originals: Record<string, TableProfile>;
  /** Tablo başına uygulanmış düzeltmeler; tabloda yoksa tablo orijinal hâlindedir. */
  fixes: Record<string, FixableIssue[]>;
}

export type DatasetState =
  | { status: "idle" }
  | { status: "loading"; name: string; download?: EngineProgress }
  | ReadyDataset | { status: "error"; message: string };

export interface FileEntry {
  file: File;
  displayName?: string;
}

const PREVIEW_ROWS = 100;

function describeError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.startsWith(UNSUPPORTED_MARK)) return msg.slice(UNSUPPORTED_MARK.length);
  return t("Dosya okunamadı: {msg}", { msg });
}

function toInputs(entries: FileEntry[]): TableInput[] {
  const taken: string[] = [];
  return entries.map((entry, i) => {
    const table = i === 0 ? PRIMARY_TABLE : tableNameFromFile(entry.file.name, taken);
    taken.push(table);
    return { file: entry.file, table, displayName: entry.displayName ?? entry.file.name };
  });
}

const previewSql = (table: string) => `SELECT * FROM "${table}" LIMIT ${PREVIEW_ROWS}`;

async function findRelationships(engine: DataEngine, tables: TableProfile[]): Promise<Relationship[]> {
  const relationships: Relationship[] = [];
  for (const candidate of relationshipCandidates(tables)) {
    const coverage = await engine.joinCoverage(candidate.left, candidate.right);
    if (coverage >= MIN_COVERAGE) relationships.push({ ...candidate, coverage });
  }
  return relationships;
}

/** Tablonun temiz görünümünü orijinalden kurar (düzeltme yoksa orijinale döndürür) ve yeni profilini verir. */
function cleanTable(engine: DataEngine, original: TableProfile, fixes: FixableIssue[]): Promise<TableProfile> {
  const columns = original.columns.map((c) => c.name);
  const build = fixes.length > 0 ? (source: string) => buildCleanSql(source, columns, fixes) : null;
  return engine.applyCleaning(original.table, build, original.name, original.sizeBytes);
}

/**
 * Tüm dosyaları yeni, kilitli bir tarayıcı içi DuckDB örneğine yükler; verilen düzeltmeleri yeniden uygular,
 * tablo profilleri ve ilişkileri döndürür.
 */
async function buildEngine(
  inputs: TableInput[],
  fixes: Record<string, FixableIssue[]> = {},
  onProgress?: (p: EngineProgress) => void,
) {
  const { DataEngine } = await import("@/lib/data/engine");
  const engine = await DataEngine.create(onProgress);
  try {
    const loaded = await engine.loadTables(inputs);
    const kept: Record<string, FixableIssue[]> = {};
    const tables: TableProfile[] = [];
    for (const t of loaded) {
      const list = fixes[t.table];
      if (list?.length) {
        tables.push(await cleanTable(engine, t, list));
        kept[t.table] = list;
      } else tables.push(t);
    }
    const relationships = await findRelationships(engine, tables);
    const previews: Record<string, QueryResult> = {};
    for (const t of tables) previews[t.table] = await engine.query(previewSql(t.table));
    const originals = Object.fromEntries(loaded.map((t) => [t.table, t]));
    return { engine, tables, originals, fixes: kept, relationships, previews };
  } catch (err) {
    await engine.dispose();
    throw err;
  }
}

export function useDataset() {
  const [state, setState] = useState<DatasetState>({ status: "idle" });
  const engineRef = useRef<DataEngine | null>(null);
  const entriesRef = useRef<FileEntry[]>([]);
  /** Hazır veri setinin son hâli; düzeltme uygularken güncel tablo listesini okumak için. */
  const readyRef = useRef<ReadyDataset | null>(null);
  const loadId = useRef(0);

  useEffect(() => () => void engineRef.current?.dispose(), []);

  const setReady = useCallback((next: ReadyDataset) => {
    readyRef.current = next;
    setState(next);
  }, []);
  const patchReady = useCallback(
    (patch: Partial<ReadyDataset>) => {
      if (readyRef.current) setReady({ ...readyRef.current, ...patch });
    },
    [setReady],
  );

  const toReady = (built: Awaited<ReturnType<typeof buildEngine>>): ReadyDataset => ({
    status: "ready",
    profile: built.tables[0],
    tables: built.tables,
    relationships: built.relationships,
    previews: built.previews,
    preview: built.previews[PRIMARY_TABLE],
    sizeBytes: built.tables.reduce((n, t) => n + t.sizeBytes, 0),
    addError: null,
    reloading: false,
    originals: built.originals,
    fixes: built.fixes,
  });

  /** Yeni veri seti: ilk dosya ana tablo, varsa diğerleri ek tablolar. */
  const load = useCallback(async (entries: FileEntry[]) => {
    if (entries.length === 0) return;
    const id = ++loadId.current;
    readyRef.current = null;
    const name = entries[0].displayName ?? entries[0].file.name;
    setState({ status: "loading", name });
    await engineRef.current?.dispose();
    engineRef.current = null;
    try {
      const limited = entries.slice(0, MAX_EXTRA_TABLES + 1);
      let shown = 0;
      const built = await buildEngine(toInputs(limited), {}, (download) => {
        // Bildirim her parçada gelir (~64 KB); ekranı yarım MB'ta bir güncellemek yeter.
        if (id !== loadId.current || download.loaded - shown < 512 * 1024) return;
        shown = download.loaded;
        setState({ status: "loading", name, download });
      });
      if (id !== loadId.current) {
        await built.engine.dispose();
        return;
      }
      engineRef.current = built.engine;
      entriesRef.current = limited;
      setReady(toReady(built));
    } catch (err) {
      if (id === loadId.current) setState({ status: "error", message: describeError(err) });
    }
  }, [setReady]);

  /**
   * Tablo kümesini değiştirir (ekle/çıkar). Motor kilitli olduğu için tüm dosyalar yeni bir örneğe yeniden yüklenir
   * ve kalan tabloların düzeltmeleri yeniden uygulanır; başarısız olursa eski motor ve durum korunur.
   */
  const replaceEntries = useCallback(async (next: FileEntry[]) => {
    const id = ++loadId.current;
    patchReady({ reloading: true, addError: null });
    try {
      const built = await buildEngine(toInputs(next), readyRef.current?.fixes ?? {});
      if (id !== loadId.current) {
        await built.engine.dispose();
        return;
      }
      const old = engineRef.current;
      engineRef.current = built.engine;
      entriesRef.current = next;
      setReady(toReady(built));
      await old?.dispose();
    } catch (err) {
      if (id === loadId.current) patchReady({ reloading: false, addError: describeError(err) });
    }
  }, [patchReady, setReady]);

  const addFiles = useCallback(
    async (files: File[]) => {
      const room = MAX_EXTRA_TABLES + 1 - entriesRef.current.length;
      if (room <= 0 || files.length === 0) {
        patchReady({ addError: `En fazla ${MAX_EXTRA_TABLES} ek tablo eklenebilir.` });
        return;
      }
      await replaceEntries([...entriesRef.current, ...files.slice(0, room).map((file) => ({ file }))]);
    },
    [patchReady, replaceEntries],
  );

  const removeTable = useCallback(
    async (table: string) => {
      const inputs = toInputs(entriesRef.current);
      const index = inputs.findIndex((i) => i.table === table);
      if (index <= 0) return; // ana tablo çıkarılamaz
      if (readyRef.current) {
        const rest = { ...readyRef.current.fixes };
        delete rest[table];
        readyRef.current = { ...readyRef.current, fixes: rest };
      }
      await replaceEntries(entriesRef.current.filter((_, i) => i !== index));
    },
    [replaceEntries],
  );

  /**
   * Bir tablonun düzeltme kümesini değiştirir. Temiz görünüm her seferinde orijinalden yeniden kurulur; boş küme
   * orijinale döndürür. Profil, önizleme ve ilişkiler güncellenir. Dönen değer: uygulandı mı.
   */
  const setFixes = useCallback(async (table: string, fixes: FixableIssue[]): Promise<boolean> => {
    const engine = engineRef.current;
    const original = readyRef.current?.originals[table];
    if (!engine || !original || readyRef.current?.reloading) return false;
    const id = loadId.current;
    patchReady({ reloading: true, addError: null });
    const stale = () => id !== loadId.current || engine !== engineRef.current || !readyRef.current;
    try {
      const profile = await cleanTable(engine, original, fixes);
      const preview = await engine.query(previewSql(table));
      if (stale()) return false;
      const tables = readyRef.current!.tables.map((t) => (t.table === table ? profile : t));
      const relationships = await findRelationships(engine, tables);
      if (stale()) return false;
      const current = readyRef.current!;
      const nextFixes = { ...current.fixes, [table]: fixes };
      if (fixes.length === 0) delete nextFixes[table];
      const previews = { ...current.previews, [table]: preview };
      setReady({
        ...current,
        tables,
        profile: tables[0],
        previews,
        preview: previews[PRIMARY_TABLE],
        relationships,
        fixes: nextFixes,
        reloading: false,
      });
      return true;
    } catch (err) {
      if (!stale()) patchReady({ reloading: false, addError: t("Düzeltme uygulanamadı: {msg}", { msg: err instanceof Error ? err.message : String(err) }) });
      return false;
    }
  }, [patchReady, setReady]);

  const reset = useCallback(async () => {
    loadId.current++;
    await engineRef.current?.dispose();
    engineRef.current = null;
    entriesRef.current = [];
    readyRef.current = null;
    setState({ status: "idle" });
  }, []);

  return { state, load, addFiles, removeTable, reset, setFixes, engine: engineRef };
}
