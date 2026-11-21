import { createRequire } from "node:module";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCleanSql, detectType, groupSpelling, isFixable, pickCanonical, scanTable, type FixableIssue, type HealthRunner, type Issue } from "./health";
import { buildColumnProfiles, buildDistinctSql, summarizeSql, type SummarizeRow } from "./profile";
import type { QueryResult, TableProfile } from "./types";

// Uygulamanın tarayıcıda kullandığı DuckDB-WASM sürümü Node'da da çalışır: SQL'ler gerçek motorda denenir.
const require = createRequire(import.meta.url);
const dist = path.resolve("node_modules/@duckdb/duckdb-wasm/dist");
const duck = require(`${dist}/duckdb-node-blocking.cjs`);

interface Conn {
  query(sql: string): { toArray(): { toJSON(): Record<string, unknown> }[] };
}
let conn: Conn;

const plain = (v: unknown) => (typeof v === "bigint" ? Number(v) : v);
const runner: HealthRunner = {
  async query(sql: string): Promise<QueryResult> {
    const rows = conn.query(sql).toArray().map((r) => Object.fromEntries(Object.entries(r.toJSON()).map(([k, v]) => [k, plain(v)])));
    return { columns: rows[0] ? Object.keys(rows[0]) : [], rows, ms: 0 };
  },
};

async function profileOf(table: string): Promise<TableProfile> {
  const n = Number((await runner.query(`SELECT count(*)::DOUBLE AS n FROM "${table}"`)).rows[0].n);
  const summary = (await runner.query(summarizeSql(table))).rows as unknown as SummarizeRow[];
  const names = summary.map((r) => r.column_name);
  const d = (await runner.query(buildDistinctSql(names, table))).rows[0];
  const exact = new Map(names.map((name, i) => [name, Number(d[`c${i}`])]));
  return { table, name: table, rowCount: n, columns: buildColumnProfiles(summary, n, exact), loadMs: 0, sizeBytes: 0 };
}

const find = <K extends Issue["kind"]>(issues: Issue[], kind: K, column?: string) =>
  issues.find((i) => i.kind === kind && (column === undefined || ("column" in i && i.column === column))) as Extract<Issue, { kind: K }> | undefined;

beforeAll(async () => {
  const db = await duck.createDuckDB(
    {
      mvp: { mainModule: `${dist}/duckdb-mvp.wasm`, mainWorker: `${dist}/duckdb-node-mvp.worker.cjs` },
      eh: { mainModule: `${dist}/duckdb-eh.wasm`, mainWorker: `${dist}/duckdb-node-eh.worker.cjs` },
    },
    new duck.VoidLogger(),
    duck.NODE_RUNTIME,
  );
  await db.instantiate();
  conn = db.connect();
  // Bilinçli olarak kirli bir satış tablosu: tekrar, farklı yazım, "N/A", metin olarak sayı/tarih, aykırı değer.
  conn.query(`CREATE TABLE data AS SELECT * FROM (VALUES
    (1, 'İzmir',   'Ege',  '1.250,5', '05.03.2025', 100.0, 'P01'),
    (2, 'izmir ',  'Ege',  '980',     '06.03.2025', 110.0, 'P02'),
    (3, 'IZMIR',   'Ege',  '12,5',    '07.03.2025', 105.0, 'P03'),
    (4, 'Ankara',  'N/A',  '300',     '08.03.2025', 95.0,  'P04'),
    (5, '  ankara','İç',   'yok',     '09.03.2025', 102.0, 'P05'),
    (6, 'İzmir',   'Ege',  '450',     '10.03.2025', 98.0,  'P06'),
    (7, 'Bursa',   '-',    '700',     '11.03.2025', 101.0, 'P07'),
    (8, 'Bursa',   'Marmara','820',   '12.03.2025', 99.0,  'P08'),
    (9, 'Bursa',   'Marmara','820',   '12.03.2025', 5000.0,'P09'),
    (10,'Ankara',  'İç',   '640',     NULL,         103.0, 'P10'),
    (11,'İstanbul','Marmara','910',   '13.03.2025', 104.0, 'P11'),
    (12,'istanbul','Marmara','510',   '14.03.2025', 97.0,  'P12'),
    (12,'istanbul','Marmara','510',   '14.03.2025', 97.0,  'P12')
  ) v(siparis_no, sehir, bolge, tutar, tarih, sure, urun_kodu)`);
});

describe("Veri Sağlığı taraması (gerçek DuckDB-WASM)", () => {
  it("tekrar eden satırı, farklı yazımları, boş yerine geçen yazıları, metin sayı/tarihi ve aykırı değeri bulur", async () => {
    const report = await scanTable(runner, "data", await profileOf("data"));
    const { issues } = report;

    expect(find(issues, "duplicates")?.count).toBe(1);

    const city = find(issues, "spelling", "sehir")!;
    const izmir = city.groups.find((g) => g.canonical === "İzmir")!;
    expect(izmir.variants.map((v) => v.value).sort()).toEqual(["IZMIR", "izmir ", "İzmir"].sort());
    expect(city.groups.find((g) => g.canonical === "Ankara")!.variants).toHaveLength(2);
    // Türkçe İ/i farkı: "İstanbul" ve "istanbul" aynı şehir.
    expect(city.groups.find((g) => g.canonical === "istanbul" || g.canonical === "İstanbul")!.variants).toHaveLength(2);

    const region = find(issues, "placeholder", "bolge")!;
    expect(region.count).toBe(2);
    expect(region.examples.map((e) => e.value).sort()).toEqual(["-", "N/A"]);

    const amount = find(issues, "type", "tutar")!;
    expect(amount).toMatchObject({ target: "number", style: "tr", failed: 1, failedExamples: ["yok"] });

    expect(find(issues, "type", "tarih")).toMatchObject({ target: "date", failed: 0 });
    expect(find(issues, "missing", "tarih")?.count).toBe(1);

    const outlier = find(issues, "outlier", "sure")!;
    expect(outlier.count).toBe(1);
    expect(outlier.examples).toEqual([5000]);

    // Kod sütunu (urun_kodu) sayıya çevrilmeye ya da yazım birleştirmeye aday değildir.
    expect(issues.some((i) => "column" in i && i.column === "urun_kodu")).toBe(false);
    expect(issues.some((i) => "column" in i && i.column === "siparis_no")).toBe(false);
  });

  it("temiz görünüm orijinale dokunmadan düzeltmeleri uygular", async () => {
    const profile = await profileOf("data");
    const report = await scanTable(runner, "data", profile);
    const fixes = report.issues.filter(isFixable);
    conn.query(`CREATE TABLE temiz AS ${buildCleanSql("data", profile.columns.map((c) => c.name), fixes)}`);

    const cities = (await runner.query("SELECT sehir, count(*)::DOUBLE AS n FROM temiz GROUP BY 1 ORDER BY 1")).rows;
    expect(cities.map((r) => r.sehir)).toEqual(["Ankara", "Bursa", "istanbul", "İzmir"].sort((a, b) => (a < b ? -1 : 1)));

    const t = (await runner.query("SELECT typeof(tutar) AS tt, typeof(tarih) AS td, count(*)::DOUBLE AS n, sum(tutar)::DOUBLE AS s, count(bolge)::DOUBLE AS b FROM temiz GROUP BY ALL")).rows[0];
    expect(t.tt).toBe("DOUBLE");
    expect(t.td).toBe("DATE");
    expect(t.n).toBe(12); // tekrar eden satır atıldı
    expect(t.s).toBeCloseTo(1250.5 + 980 + 12.5 + 300 + 450 + 700 + 820 + 820 + 640 + 910 + 510, 6);
    expect(t.b).toBe(10); // "N/A" ve "-" artık eksik değer

    const original = (await runner.query("SELECT count(*)::DOUBLE AS n, typeof(tutar) AS tt FROM data GROUP BY ALL")).rows[0];
    expect(original).toEqual({ n: 13, tt: "VARCHAR" });
  });

  it("tek düzeltme seçilince yalnızca o uygulanır", async () => {
    const profile = await profileOf("data");
    const report = await scanTable(runner, "data", profile);
    const only = report.issues.filter((i): i is FixableIssue => i.id === "placeholder:bolge");
    const res = await runner.query(`${buildCleanSql("data", profile.columns.map((c) => c.name), only)} ORDER BY siparis_no`);
    expect(res.rows).toHaveLength(13);
    expect(res.rows[1].sehir).toBe("izmir ");
    expect(res.rows[3].bolge).toBeNull();
  });

  it("tırnak ve özel karakterli sütun adları ve değerlerle çalışır", async () => {
    conn.query(`CREATE TABLE "o'dd" AS SELECT * FROM (VALUES ('O''Brien'), ('o''brien '), ('X'), ('Y'), ('Z')) v("ad ""soyad""")`);
    const profile = await profileOf("o'dd");
    const report = await scanTable(runner, "o'dd", profile);
    const fixes = report.issues.filter(isFixable);
    expect(fixes.map((f) => f.kind)).toEqual(["spelling"]);
    const res = await runner.query(`SELECT DISTINCT * FROM (${buildCleanSql("o'dd", profile.columns.map((c) => c.name), fixes)}) ORDER BY 1`);
    expect(res.rows.map((r) => r['ad "soyad"'])).toEqual(["O'Brien", "X", "Y", "Z"]);
  });
});

describe("yardımcılar", () => {
  it("hedef yazım boşluk sorunu olmayanlar arasında en sık olandır", () => {
    expect(pickCanonical([{ value: "izmir ", count: 9 }, { value: "İzmir", count: 3 }, { value: "IZMIR", count: 1 }])).toBe("İzmir");
    expect(pickCanonical([{ value: " a ", count: 2 }, { value: "a  ", count: 1 }])).toBe("a");
  });

  it("tek yazımlı anahtar sorun sayılmaz", () => {
    expect(groupSpelling([{ key: "a", value: "A", count: 3 }])).toEqual([]);
  });

  it("başında sıfır olan değerlerde sayı önerilmez, az değerde tür önerilmez", () => {
    const base = { nonNull: 10, placeholders: 0, numTr: 10, numEn: 10, dates: 0, commas: 0, leadingZero: 0 };
    expect(detectType(base)).toMatchObject({ target: "number", style: "en" });
    expect(detectType({ ...base, leadingZero: 2 })).toBeNull();
    expect(detectType({ ...base, nonNull: 3, numEn: 3, numTr: 3 })).toBeNull();
    expect(detectType({ ...base, numEn: 8, numTr: 8 })).toBeNull();
  });
});
