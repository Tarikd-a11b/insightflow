"use client";

import * as duckdb from "@duckdb/duckdb-wasm";
import { Type, type Table } from "apache-arrow";
import { buildColumnProfiles, buildDistinctSql, quoteIdent, summarizeSql, type SummarizeRow } from "./profile";
import type { QueryResult, TableProfile } from "./types";
import { t } from "@/lib/i18n";
import { UNSUPPORTED_MARK } from "./types";

export interface TableInput {
  file: File;
  /** SQL tablo adı (ilk tablo her zaman `data`). */
  table: string;
  displayName: string;
}

/**
 * Tarayıcı içi veri motoru. Her veri seti kendi DuckDB örneğinde yaşar: dosyalar tablolara alınır (ilki `data`),
 * ardından motor dış erişime kilitlenir.
 * Hiçbir satır sunucuya gönderilmez.
 */

const BUNDLES: duckdb.DuckDBBundles = {
  mvp: { mainModule: "/duckdb/duckdb-mvp.wasm", mainWorker: "/duckdb/duckdb-browser-mvp.worker.js" },
  eh: { mainModule: "/duckdb/duckdb-eh.wasm", mainWorker: "/duckdb/duckdb-browser-eh.worker.js" },
};

export type SourceFormat = "csv" | "parquet" | "excel";

export function detectFormat(fileName: string): SourceFormat | null {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "csv" || ext === "tsv" || ext === "txt") return "csv";
  if (ext === "parquet") return "parquet";
  if (ext === "xlsx" || ext === "xls") return "excel";
  return null;
}

async function toDuckDbInput(file: File, format: SourceFormat, index: number): Promise<{ name: string; bytes: Uint8Array; reader: string }> {
  if (format === "excel") {
    // Excel'i önce yerelde CSV'ye çeviriyoruz; DuckDB'nin excel eklentisi ağdan indirilmek zorunda.
    const XLSX = await import("xlsx");
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const csv = XLSX.utils.sheet_to_csv(sheet, { dateNF: "yyyy-mm-dd" });
    return { name: `upload_${index}.csv`, bytes: new TextEncoder().encode(csv), reader: "read_csv_auto" };
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  return format === "parquet"
    ? { name: `upload_${index}.parquet`, bytes, reader: "read_parquet" }
    : { name: `upload_${index}.csv`, bytes, reader: "read_csv_auto" };
}

/** Türkçe bölge ayarlı Excel'in CSV çıktısı `;` ile ayrılır ve ondalıkta virgül kullanır. */
async function csvOptions(conn: duckdb.AsyncDuckDBConnection, fileName: string): Promise<string> {
  try {
    const res = await conn.query(`SELECT Delimiter AS d FROM sniff_csv('${fileName}')`);
    return String(res.toArray()[0].d) === ";" ? ", decimal_separator = ','" : "";
  } catch {
    return "";
  }
}

/** Arrow TIME birimi → saniyeye bölen (SECOND, MILLISECOND, MICROSECOND, NANOSECOND). */
const TIME_DIVISOR = [1, 1e3, 1e6, 1e9];

/**
 * Gün içi saat (TIME) Arrow'dan gece yarısından beri geçen süre olarak gelir (DuckDB'de mikrosaniye):
 * çevrilmezse 07:17 tabloda "26.220.000.000" görünür. Saniye yoksa SS:DD, varsa SS:DD:ss.
 */
export function formatTimeOfDay(value: number, unit: number): string {
  const total = Math.round(value / (TIME_DIVISOR[unit] ?? 1e6));
  const h = Math.floor(total / 3600) % 24;
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return sec ? `${pad(h)}:${pad(m)}:${pad(sec)}` : `${pad(h)}:${pad(m)}`;
}

function toPlain(value: unknown, typeId: Type, unit = 2): unknown {
  if (value === null || value === undefined) return null;
  if (typeId === Type.Time && (typeof value === "number" || typeof value === "bigint")) return formatTimeOfDay(Number(value), unit);
  if (typeof value === "bigint") return Number(value);
  if (typeId === Type.Date || typeId === Type.Timestamp) {
    const d = value instanceof Date ? value : new Date(value as number);
    const iso = d.toISOString();
    return typeId === Type.Date || iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso.replace("T", " ").slice(0, 19);
  }
  return value;
}

export function tableToResult(table: Table, ms: number): QueryResult {
  const fields = table.schema.fields;
  const rows = table.toArray().map((row) => {
    const obj: Record<string, unknown> = {};
    for (const f of fields) obj[f.name] = toPlain(row[f.name], f.typeId, (f.type as { unit?: number }).unit);
    return obj;
  });
  return { columns: fields.map((f) => f.name), rows, ms };
}

const sqlString = (text: string) => `'${text.replace(/'/g, "''")}'`;

export interface EngineProgress {
  loaded: number;
  /** Bilinmiyorsa null (yalnızca inen miktar gösterilir). */
  total: number | null;
}

/** Derlemede yazılan dosya boyutları (scripts/copy-duckdb.mjs); okunamazsa yüzde gösterilmez. */
async function expectedSize(url: string): Promise<number | null> {
  try {
    const res = await fetch("/duckdb/sizes.json");
    const sizes = (await res.json()) as Record<string, number>;
    return sizes[new URL(url, window.location.origin).pathname] ?? null;
  } catch {
    return null;
  }
}

export class DataEngine {
  private constructor(
    private db: duckdb.AsyncDuckDB,
    private worker: Worker,
    private conn: duckdb.AsyncDuckDBConnection,
  ) {}

  /**
   * `onProgress`: motor dosyasının (~36 MB, sıkıştırılmış ~9 MB) indirilme ilerlemesi. İlk ziyarette yavaş bağlantıda
   * uzun sürebilir; sonraki açılışlarda tarayıcı önbelleğinden gelir.
   */
  static async create(onProgress?: (p: EngineProgress) => void): Promise<DataEngine> {
    const bundle = await duckdb.selectBundle(BUNDLES);
    const expected = onProgress ? expectedSize(bundle.mainModule) : Promise.resolve(null);
    const worker = new Worker(bundle.mainWorker!);
    const db = new duckdb.AsyncDuckDB(new duckdb.VoidLogger(), worker);
    let total: number | null = null;
    void expected.then((n) => (total = n));
    await db.instantiate(bundle.mainModule, null, (p) => {
      // Sıkıştırılmış yanıtta bytesTotal 0 gelir; sayılan baytlar açılmış hâldir, toplam da açılmış boyuttur.
      const known = p.bytesTotal > p.bytesLoaded ? p.bytesTotal : total;
      onProgress?.({ loaded: p.bytesLoaded, total: known && known >= p.bytesLoaded ? known : null });
    });
    await db.open({
      query: { castBigIntToDouble: true, castDecimalToDouble: true, castTimestampToDate: true },
    });
    const conn = await db.connect();
    // Eklentiler (parquet, json) varsayılan olarak extensions.duckdb.org'dan indirilir; kendi alan adımıza yönlendir.
    // scripts/copy-duckdb.mjs derleme sırasında bu dosyaları public/duckdb/extensions altına koyar.
    const repo = `${window.location.origin}/duckdb/extensions`;
    await conn.query(`SET custom_extension_repository = '${repo}'`);
    await conn.query(`SET autoinstall_extension_repository = '${repo}'`);
    return new DataEngine(db, worker, conn);
  }

  /**
   * Dosyaları tablolara alır (ilki `data`), ardından motoru dış erişime kilitler ve her tablonun profilini döndürür.
   * Kilit tek yönlüdür: sonradan dosya eklemek için yeni bir motor örneğiyle tüm dosyalar yeniden yüklenir.
   */
  async loadTables(inputs: TableInput[]): Promise<TableProfile[]> {
    for (const input of inputs) {
      if (!detectFormat(input.file.name)) {
        throw new Error(UNSUPPORTED_MARK + t("“{name}” desteklenmiyor. CSV, Parquet veya Excel (.xlsx) yükleyin.", { name: input.file.name }));
      }
    }
    const started = performance.now();

    for (const [i, input] of inputs.entries()) {
      const source = await toDuckDbInput(input.file, detectFormat(input.file.name)!, i);
      await this.db.registerFileBuffer(source.name, source.bytes);
      const options = source.reader === "read_csv_auto" ? await csvOptions(this.conn, source.name) : "";
      await this.conn.query(`CREATE TABLE ${quoteIdent(input.table)} AS SELECT * FROM ${source.reader}('${source.name}'${options})`);
      await this.db.dropFile(source.name);
    }

    // "Neden değişti?" analizi sorguları DuckDB'nin ayrıştırıcısıyla çözümler (json_serialize_sql); eklenti kilitten önce
    // yüklenmeli, sonra dış erişim kapanır. Yüklenemezse yalnızca o analiz devre dışı kalır.
    await this.conn.query("LOAD json").catch(() => {});

    // Veri içeride; bundan sonra hiçbir sorgu dosya veya ağa erişemez ve bu ayar geri açılamaz.
    await this.conn.query("SET enable_external_access = false");
    await this.conn.query("SET lock_configuration = true");
    await this.assertLocked();

    const profiles: TableProfile[] = [];
    for (const input of inputs) {
      profiles.push(await this.profileTable(input.table, input.displayName, input.file.size, started));
    }
    return profiles;
  }

  private async profileTable(name: string, displayName: string, sizeBytes: number, started: number): Promise<TableProfile> {
    const table = quoteIdent(name);
    const rowCount = Number((await this.conn.query(`SELECT count(*)::DOUBLE AS n FROM ${table}`)).toArray()[0].n);
    const summary = tableToResult(await this.conn.query(summarizeSql(name)), 0).rows as unknown as SummarizeRow[];
    const names = summary.map((r) => r.column_name);
    const distinctRow = (await this.conn.query(buildDistinctSql(names, name))).toArray()[0];
    const exact = new Map(names.map((n, i) => [n, Number(distinctRow[`c${i}`])]));
    return {
      table: name,
      name: displayName,
      rowCount,
      columns: buildColumnProfiles(summary, rowCount, exact),
      loadMs: Math.round(performance.now() - started),
      sizeBytes,
    };
  }

  /** Temizlenmiş tabloların orijinal hâlleri bu adla saklanır. Modele giden şemada yer almaz, sorgulanamaz. */
  private cleaned = new Set<string>();
  static rawName = (table: string) => `__orijinal_${table}`;

  /** Veri Sağlığı taraması için tablonun orijinal hâlinin motordaki adı. */
  sourceOf(table: string): string {
    return this.cleaned.has(table) ? DataEngine.rawName(table) : table;
  }

  /**
   * Tabloyu orijinalden türetilen temiz görünümle değiştirir (`build`, orijinalin motordaki adını alıp SELECT kurar) ya
   * da `build` null ise orijinale döndürür. Orijinal satırlar hiçbir durumda değiştirilmez; yeni profil döner.
   */
  async applyCleaning(table: string, build: ((source: string) => string) | null, displayName: string, sizeBytes: number): Promise<TableProfile> {
    const started = performance.now();
    const raw = quoteIdent(DataEngine.rawName(table));
    const target = quoteIdent(table);
    if (build === null) {
      if (this.cleaned.has(table)) {
        await this.conn.query(`DROP TABLE ${target}`);
        await this.conn.query(`ALTER TABLE ${raw} RENAME TO ${target}`);
        this.cleaned.delete(table);
      }
    } else {
      const select = build(DataEngine.rawName(table));
      if (this.cleaned.has(table)) {
        // Hata verirse CREATE OR REPLACE önceki temiz görünümü yerinde bırakır.
        await this.conn.query(`CREATE OR REPLACE TABLE ${target} AS ${select}`);
      } else {
        await this.conn.query(`ALTER TABLE ${target} RENAME TO ${raw}`);
        try {
          await this.conn.query(`CREATE TABLE ${target} AS ${select}`);
        } catch (err) {
          // İlk temizlik kurulamazsa tablo orijinal adına döner; yarım kalmış durum bırakılmaz.
          await this.conn.query(`ALTER TABLE ${raw} RENAME TO ${target}`);
          throw err;
        }
        this.cleaned.add(table);
      }
    }
    return this.profileTable(table, displayName, sizeBytes, started);
  }

  /** Sol tablodaki farklı anahtar değerlerinden kaçının sağ tabloda bulunduğu (0–1). Değerler tarayıcıdan çıkmaz. */
  async joinCoverage(left: { table: string; column: string }, right: { table: string; column: string }): Promise<number> {
    const l = quoteIdent(left.column);
    const r = quoteIdent(right.column);
    const res = await this.conn.query(
      `SELECT COUNT(DISTINCT a.${l})::DOUBLE AS n, COUNT(DISTINCT a.${l}) FILTER (WHERE b.k IS NOT NULL)::DOUBLE AS matched
       FROM ${quoteIdent(left.table)} a LEFT JOIN (SELECT DISTINCT ${r} AS k FROM ${quoteIdent(right.table)}) b ON a.${l} = b.k`,
    );
    const row = res.toArray()[0];
    return Number(row.n) > 0 ? Number(row.matched) / Number(row.n) : 0;
  }
  /** Kilidin gerçekten devrede olduğunu doğrular; değilse veri setini kullanıma açmaz. */
  private async assertLocked(): Promise<void> {
    // Ayarı geri açmayı deneyerek doğrulamak da mümkün, ama worker her reddi konsola hata olarak basıyor ve
    // kullanıcıyı yanıltıyordu. İki ayarın güncel değerini okumak aynı güvenceyi sessizce veriyor.
    const res = await this.conn.query(
      "SELECT current_setting('enable_external_access')::VARCHAR AS ext, current_setting('lock_configuration')::VARCHAR AS locked",
    );
    const row = res.toArray()[0];
    if (String(row.ext).toLowerCase() !== "false" || String(row.locked).toLowerCase() !== "true") {
      throw new Error(t("Güvenlik kilidi uygulanamadı (dış erişim açık veya ayarlar değiştirilebilir)."));
    }
  }

  /** Bir sütunun farklı değerleri (örnek değer paylaşım önizlemesi için); `limit`+1 okunur ki fazlası anlaşılsın. */
  async distinctValues(table: string, column: string, limit: number): Promise<unknown[]> {
    const col = quoteIdent(column);
    const result = await this.conn.query(
      `SELECT DISTINCT ${col}::VARCHAR AS v FROM ${quoteIdent(table)} WHERE ${col} IS NOT NULL ORDER BY 1 LIMIT ${limit + 1}`,
    );
    return result.toArray().map((r) => r.v);
  }

  async query(sql: string): Promise<QueryResult> {
    const started = performance.now();
    const table = await this.conn.query(sql);
    return tableToResult(table, Math.round(performance.now() - started));
  }

  /** SQL'i DuckDB'nin kendi ayrıştırıcısıyla JSON sözdizimi ağacına çevirir (çalıştırmaz). */
  async parseSql(sql: string): Promise<unknown> {
    const res = await this.conn.query(`SELECT json_serialize_sql(${sqlString(sql)})::VARCHAR AS ast`);
    return JSON.parse(String(res.toArray()[0].ast));
  }

  /** `parseSql` ağacını (değiştirilmiş olabilir) yeniden SQL metnine çevirir. */
  async renderSql(ast: unknown): Promise<string> {
    // query_location yalnızca hata mesajı konumu; "konum yok" değeri 2^64-1 olduğundan JSON.parse'ta yuvarlanır ve
    // DuckDB geri okurken reddeder. Anlamı olmadığı için 0 yazılır.
    const json = JSON.stringify(ast, (key, value) => (key === "query_location" ? 0 : value));
    const res = await this.conn.query(`SELECT json_deserialize_sql(${sqlString(json)}::JSON) AS sql`);
    return String(res.toArray()[0].sql);
  }

  async dispose(): Promise<void> {
    await this.conn.close().catch(() => {});
    await this.db.terminate().catch(() => {});
    this.worker.terminate();
  }
}
