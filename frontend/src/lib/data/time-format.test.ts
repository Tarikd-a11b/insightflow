import { createRequire } from "node:module";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Table } from "apache-arrow";

vi.mock("@duckdb/duckdb-wasm", () => ({}));
const { formatTimeOfDay, tableToResult } = await import("./engine");

// Gerçek motor: TIME sütunu Arrow'dan hangi tip/birimle geliyorsa tabloda saat olarak görünmeli.
const require = createRequire(import.meta.url);
const dist = path.resolve("node_modules/@duckdb/duckdb-wasm/dist");
const duck = require(`${dist}/duckdb-node-blocking.cjs`);
let conn: { query(sql: string): Table };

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
});

describe("gün içi saat (TIME)", () => {
  it("mikrosaniye yerine SS:DD gösterilir; saniye varsa SS:DD:ss", () => {
    const res = tableToResult(conn.query("SELECT TIME '07:17:00' AS t, TIME '21:59:30' AS s, NULL::TIME AS n"), 0);
    expect(res.rows[0]).toEqual({ t: "07:17", s: "21:59:30", n: null });
  });

  it("birimden bağımsız çevrilir", () => {
    expect(formatTimeOfDay(26_220_000_000, 2)).toBe("07:17");
    expect(formatTimeOfDay(26_220_000, 1)).toBe("07:17");
    expect(formatTimeOfDay(0, 0)).toBe("00:00");
  });
});
