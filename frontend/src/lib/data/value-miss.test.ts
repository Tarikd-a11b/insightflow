import { createRequire } from "node:module";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { ColumnProfile, QueryResult } from "./types";
import { columnBefore, findValueMisses, stringLiterals } from "./value-miss";

// Uygulamanın tarayıcıda kullandığı DuckDB-WASM Node'da da çalışır: teşhis sorguları gerçek motorda denenir.
const require = createRequire(import.meta.url);
const dist = path.resolve("node_modules/@duckdb/duckdb-wasm/dist");
const duck = require(`${dist}/duckdb-node-blocking.cjs`);

interface Conn {
  query(sql: string): { toArray(): { toJSON(): Record<string, unknown> }[] };
}
let conn: Conn;
const plain = (v: unknown) => (typeof v === "bigint" ? Number(v) : v);
const runner = {
  async query(sql: string): Promise<QueryResult> {
    const rows = conn.query(sql).toArray().map((r) => Object.fromEntries(Object.entries(r.toJSON()).map(([k, v]) => [k, plain(v)])));
    return { columns: rows[0] ? Object.keys(rows[0]) : [], rows, ms: 0 };
  },
};

const col = (name: string, kind: ColumnProfile["kind"], distinct: number): ColumnProfile => ({
  name,
  type: kind === "text" ? "VARCHAR" : "DOUBLE",
  kind,
  min: null,
  max: null,
  distinct,
  nullPercent: 0,
  categorical: kind === "text",
  identifier: false,
});

// Pastane satışlarının küçük bir kopyası: ödeme az kategorili, ürün çok kategorili (ve kirli yazımlı).
const products = ["Americano", "americano", "Latte", "LATTE", "Croissant", "Simit", "Tea", "Espresso", "Cappuccino", "Flat white", "Tiramisu", "Lemonade", "Water", "Iced latte"];
const tables = [{ table: "data", columns: [col("product", "text", products.length), col("payment_method", "text", 4), col("line_total", "numeric", 10)] }];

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
  const pays = ["Card", "Card", "Cash", "Meal card", "Online"];
  const rows = products.flatMap((p, i) => pays.map((pay, j) => `('${p}', '${pay}', ${10 * (i + j)})`));
  conn.query(`CREATE TABLE data (product VARCHAR, payment_method VARCHAR, line_total DOUBLE)`);
  conn.query(`INSERT INTO data VALUES ${rows.join(",")}`);
});

describe("stringLiterals", () => {
  it("metin sabitlerini alır; tarih, sayı ve LIKE jokerlerini ayıklar", () => {
    const lits = stringLiterals("SELECT * FROM data WHERE a ILIKE '%kredi kart%' AND d >= '2025-01-01' AND x = '5' AND b = 'O''Brien'");
    expect(lits.map((l) => [l.value, l.pattern])).toEqual([
      ["kredi kart", true],
      ["O'Brien", false],
    ]);
  });
});

describe("columnBefore", () => {
  it("sabitten önce en son anılan sütunu seçer (tırnaklı ya da tırnaksız)", () => {
    const sql = `SELECT product FROM data WHERE "payment_method" = 'Kredi'`;
    expect(columnBefore(sql, sql.indexOf("'Kredi'"), ["product", "payment_method"])).toBe("payment_method");
  });
});

describe("findValueMisses", () => {
  it("az kategorili sütunda tutmayan değer için sütunun tüm değerlerini verir", async () => {
    const sql = "SELECT product, sum(line_total) AS t FROM data WHERE payment_method ILIKE '%kredi kartı%' GROUP BY 1";
    const misses = await findValueMisses(runner, sql, tables);
    expect(misses).toHaveLength(1);
    expect(misses[0]).toMatchObject({ column: "payment_method", literal: "kredi kartı", complete: true });
    expect(misses[0].candidates[0]).toBe("Card");
    expect(new Set(misses[0].candidates)).toEqual(new Set(["Card", "Cash", "Meal card", "Online"]));
  });

  it("çok kategorili sütunda en benzer değerleri verir ve tutan filtreyi rapor etmez", async () => {
    const sql = "SELECT payment_method, count(*) FROM data WHERE product = 'Amerikano' AND payment_method = 'Card' GROUP BY 1";
    const misses = await findValueMisses(runner, sql, [{ table: "data", columns: [col("product", "text", 40), col("payment_method", "text", 4)] }]);
    expect(misses).toHaveLength(1);
    expect(misses[0]).toMatchObject({ column: "product", literal: "Amerikano", complete: false });
    expect(misses[0].candidates.slice(0, 2).sort()).toEqual(["Americano", "americano"]);
  });

  it("yazımca uzak, başka dildeki ad için de en yakın değerleri verir (kruvasan ↔ Croissant)", async () => {
    const sql = "SELECT channel FROM data WHERE product ILIKE '%kruvasan%'";
    const [miss] = await findValueMisses(runner, sql, [{ table: "data", columns: [col("product", "text", 40)] }]);
    expect(miss.candidates).toContain("Croissant");
    expect(miss.candidates.length).toBeLessThanOrEqual(12);
  });

  it("büyük/küçük harf farkı veya kısmi eşleşme ıska sayılmaz", async () => {
    const sql = "SELECT * FROM data WHERE product = 'latte' OR product ILIKE '%croiss%'";
    expect(await findValueMisses(runner, sql, tables)).toEqual([]);
  });
});
