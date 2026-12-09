import { requestRepair, requestSql, type ChartKind, type HistoryItem, type SchemaPayload, type SqlResponse } from "./api";
import type { QueryResult } from "./data/types";
import type { ValueMiss } from "./data/value-miss";
import { sanitizeError } from "./sanitize";
import { t } from "./i18n";

export const MAX_REPAIRS = 3;

export type AskStep = { kind: "writing" } | { kind: "running" } | { kind: "repairing"; attempt: number };

export type AskOutcome =
  | {
      kind: "answer";
      sql: string;
      explanation: string;
      chart: ChartKind;
      limited: boolean;
      /** false: SQL hiçbir tabloyu okumadı; sonuç veriden değil modelden geliyor (uyarı gösterilir). */
      usesData?: boolean;
      result: QueryResult;
      /** Boş sonuçta: filtreye yazılan ama veride hiç geçmeyen değerler (tarayıcıda bulunur, bkz. value-miss.ts). */
      valueMisses?: ValueMiss[];
      repairs: number;
      totalMs: number;
    }
  | { kind: "unanswerable"; reason: string; offTopic?: boolean }
  | { kind: "failed"; message: string; lastSql?: string };

interface Runner {
  query(sql: string): Promise<QueryResult>;
}

/**
 * Soru → sunucudan doğrulanmış SQL → tarayıcıda çalıştırma. Sorgu hata verirse temizlenmiş hata
 * mesajıyla en fazla MAX_REPAIRS kez onarım istenir. Sonuç satırları hiçbir zaman sunucuya gitmez.
 */
export async function ask(
  engine: Runner,
  question: string,
  schema: SchemaPayload,
  onStep: (step: AskStep) => void,
  signal?: AbortSignal,
  history: HistoryItem[] = [],
): Promise<AskOutcome> {
  const started = performance.now();
  onStep({ kind: "writing" });
  let response: SqlResponse = await requestSql(question, schema, signal, history);

  for (let repairs = 0; ; repairs++) {
    if (response.status === "unanswerable") return { kind: "unanswerable", reason: response.reason, offTopic: response.off_topic === true };

    onStep({ kind: "running" });
    try {
      const result = await engine.query(response.sql);
      return {
        kind: "answer",
        sql: response.sql,
        explanation: response.explanation,
        chart: response.chart,
        limited: response.limited,
        usesData: response.uses_data !== false,
        result,
        repairs,
        totalMs: Math.round(performance.now() - started),
      };
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      if (repairs >= MAX_REPAIRS) {
        return {
          kind: "failed",
          message: t("Sorgu {n} onarım denemesinden sonra da çalışmadı: {err}", { n: MAX_REPAIRS, err: sanitizeError(raw) }),
          lastSql: response.sql,
        };
      }
      onStep({ kind: "repairing", attempt: repairs + 1 });
      response = await requestRepair(
        { question, schema, sql: response.sql, error: sanitizeError(raw), attempt: repairs + 1, history },
        signal,
      );
    }
  }
}
