"""Gerçek modelle uçtan uca doğruluk değerlendirmesi.

Her soru için: soru → doğrulanmış SQL → DuckDB'de çalıştırma (hata olursa tarayıcıdaki gibi en fazla 3 onarım)
→ sonuç tablosu, elle yazılmış referans SQL'in sonucuyla karşılaştırılır (soru seti: eval_cases.py).

Çalıştırma: uv run python scripts/eval_llm.py [--values] [--glossary] [--no-loop] [--only=e01,s08] [--label=ad]
  --values    az kategorili metin sütunlarının değerlerini de gönderir (arayüzdeki onaylı paylaşım)
  --glossary  her veri setinin sözlük terimlerini gönderir (arayüzdeki iş terimleri sözlüğü)
  --no-loop   self-correction kapalı: doğrulayıcı reddi modele geri beslenmez, çalışma hatası onarılmaz (ablation)
Sonuç docs/eval/<label>.json dosyasına yazılır.
"""

from __future__ import annotations

import asyncio
import datetime as dt
import io
import json
import logging
import math
import re
import sys
import time
from decimal import Decimal
from pathlib import Path

import duckdb

sys.path.insert(0, str(Path(__file__).resolve().parent))
from eval_cases import CASES, Case  # noqa: E402

from insightflow.config import settings  # noqa: E402
from insightflow.llm import GeminiSqlGenerator, LlmUnavailableError, PreviousAttempt, QueryContext  # noqa: E402
from insightflow.schemas import ColumnSchema, GlossaryEntry, Relationship, SqlAnswer, TableSchema  # noqa: E402
from insightflow.service import MAX_VALIDATION_ROUNDS, SqlGenerationFailed, answer  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
DEMO = ROOT / "frontend" / "public" / "demo"
OUT = ROOT / "docs" / "eval"
MAX_REPAIRS = 3


# --- Sonuç karşılaştırma --------------------------------------------------------------------------------------

def _norm(v: object) -> object:
    if v is None:
        return None
    if isinstance(v, bool):
        return float(v)
    if isinstance(v, (int, float, Decimal)):
        return float(v)
    if isinstance(v, dt.datetime):
        return v.date().isoformat() if v.time() == dt.time() else v.isoformat()
    if isinstance(v, dt.date):
        return v.isoformat()
    s = str(v).strip()
    if re.fullmatch(r"\d{4}-\d{2}", s):
        return s + "-01"
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}[ T]00:00:00(\.0+)?", s):
        return s[:10]
    return s.casefold()


def _is_num(col: list[object]) -> bool:
    return all(v is None or isinstance(v, float) for v in col) and any(isinstance(v, float) for v in col)


def _close(a: object, b: object, rel_tol: float) -> bool:
    if isinstance(a, float) and isinstance(b, float):
        return math.isclose(a, b, rel_tol=rel_tol, abs_tol=0.011)
    return a == b


def _sort_key(v: object) -> tuple:
    return (0, "", 0.0) if v is None else (1, v, 0.0) if isinstance(v, str) else (2, "", v)


def compare(ref: list[tuple], got: list[tuple], mode: str = "all", rel_tol: float = 1e-3) -> tuple[bool, str]:
    """Sonuç tablolarını sütun adı ve sırasından bağımsız karşılaştırır. Model fazladan sütun verebilir; her referans
    sütununa uyan bir model sütunu bulunmalı (oranlar 0–1 veya yüzde olabilir) ve satırlar birlikte tutmalıdır."""
    if mode == "first_row":
        ref, got = ref[:1], got[:1]
    if len(ref) != len(got):
        return False, f"satır sayısı farklı: beklenen {len(ref)}, gelen {len(got)}"
    if not ref:
        return True, "ikisi de boş"
    R = [[_norm(v) for v in row] for row in ref]
    G = [[_norm(v) for v in row] for row in got]
    rcols, gcols = list(zip(*R)), list(zip(*G))
    mapping: list[tuple[int, float]] = []
    used: set[int] = set()
    for j, rc in enumerate(rcols):
        found = None
        for k, gc in enumerate(gcols):
            if k in used:
                continue
            if _is_num(list(rc)) and _is_num(list(gc)):
                for scale in (1.0, 100.0, 0.01):
                    scaled = [None if v is None else v / scale for v in gc]
                    if all(_close(a, b, rel_tol) for a, b in zip(sorted(rc, key=_sort_key), sorted(scaled, key=_sort_key))):
                        found = (k, scale)
                        break
            elif sorted(rc, key=_sort_key) == sorted(gc, key=_sort_key):
                found = (k, 1.0)
            if found:
                break
        if not found:
            return False, f"{j + 1}. referans sütununa uyan sütun yok (örnek beklenen: {list(rc)[:3]})"
        used.add(found[0])
        mapping.append(found)
    projected = [[None if row[k] is None else row[k] / s if isinstance(row[k], float) else row[k] for k, s in mapping] for row in G]
    key = lambda row: tuple(_sort_key(v) for v in row)  # noqa: E731
    for a, b in zip(sorted(R, key=key), sorted(projected, key=key)):
        if not all(_close(x, y, rel_tol) for x, y in zip(a, b)):
            return False, f"satırlar eşleşmiyor: beklenen {a}, gelen {b}"
    return True, "eşleşti"


# --- Çalıştırma -----------------------------------------------------------------------------------------------

class CountingGenerator:
    """Model çağrılarını sayar (doğrulayıcı geri beslemesi dahil)."""

    def __init__(self, inner: GeminiSqlGenerator):
        self.inner = inner
        self.calls = 0
        # Yoğunluk (503) yüzünden yapılan yeniden denemeler; model çağrısı sayılmaz, ayrıca raporlanır.
        self.busy_retries = 0

    async def generate(self, ctx, previous=None, attempt=1):
        self.calls += 1
        # Tek modelli koşularda (ör. GEMINI_MODELS=gemma-...) zincirde geçilecek başka model yoktur; geçici yoğunlukta
        # beklenip aynı istek yeniden denenir. Yanıt gelirse sonuç etkilenmez, yalnızca süre uzar.
        for wait in (10, 20, 40, 60):
            try:
                return await self.inner.generate(ctx, previous, attempt)
            except LlmUnavailableError as err:
                if "503" not in str(err):
                    raise
                self.busy_retries += 1
                await asyncio.sleep(wait)
        return await self.inner.generate(ctx, previous, attempt)


def schema_of(con: duckdb.DuckDBPyConnection, table: str, with_values: bool) -> list[ColumnSchema]:
    columns = [ColumnSchema(name=n, type=t) for n, t, *_ in con.execute(f"DESCRIBE {table}").fetchall()]
    if with_values:
        # Arayüzdeki onaylı paylaşımın aynısı: en fazla 12 farklı değeri olan metin sütunlarının değerleri.
        for c in columns:
            if c.type != "VARCHAR":
                continue
            values = [v for (v,) in con.execute(f'SELECT DISTINCT "{c.name}" FROM {table} WHERE "{c.name}" IS NOT NULL ORDER BY 1 LIMIT 13').fetchall()]
            if len(values) <= 12:
                c.values = [str(v)[:60] for v in values]
    return columns


def open_dataset(dataset: str | tuple[str, ...]) -> tuple[duckdb.DuckDBPyConnection, list[str]]:
    files = (dataset,) if isinstance(dataset, str) else dataset
    con = duckdb.connect()
    names = ["data"] + [Path(f).stem for f in files[1:]]
    for name, f in zip(names, files):
        con.execute(f"CREATE TABLE {name} AS SELECT * FROM read_parquet('{(DEMO / f).as_posix()}')")
    con.execute("SET enable_external_access = false")
    return con, names[1:]


async def run_case(gen: CountingGenerator, case: Case, flags: dict[str, bool], glossary: list[GlossaryEntry]) -> dict:
    con, extra = open_dataset(case.dataset)
    tables = [TableSchema(name=t, columns=schema_of(con, t, flags["values"])) for t in extra]
    rels = [Relationship(left="data.musteri_id", right=f"{t}.musteri_id") for t in extra]
    ctx = QueryContext(case.question, schema_of(con, "data", flags["values"]), [], tables, rels, glossary)
    rounds = 1 if flags["no_loop"] else MAX_VALIDATION_ROUNDS
    repairs_allowed = 0 if flags["no_loop"] else MAX_REPAIRS

    gen.calls = 0
    started = time.perf_counter()
    rec: dict = {"id": case.id, "question": case.question, "glossary_case": bool(case.glossary)}
    previous: PreviousAttempt | None = None
    repairs = 0
    try:
        while True:
            result = await answer(gen, ctx, previous, max_rounds=rounds)
            if not isinstance(result, SqlAnswer):
                rec |= {"outcome": "correct_refusal" if case.reference is None else "false_refusal", "detail": result.reason}
                break
            rec["sql"] = result.sql
            try:
                got = con.execute(result.sql).fetchall()
            except duckdb.Error as err:
                if repairs >= repairs_allowed:
                    rec |= {"outcome": "error", "detail": (str(err).splitlines() or [repr(err)])[0][:200]}
                    break
                repairs += 1
                previous = PreviousAttempt(sql=result.sql, error=str(err))
                continue
            if case.reference is None:
                rec |= {"outcome": "answered_unanswerable", "detail": f"{len(got)} satır döndü"}
                break
            ok, detail = compare(con.execute(case.reference).fetchall(), got, case.mode, case.rel_tol)
            rec |= {"outcome": "correct" if ok else "wrong", "detail": detail, "sample": [list(map(str, r)) for r in got[:3]]}
            break
    except SqlGenerationFailed as err:
        rec |= {"outcome": "unsafe", "detail": f"güvenli sorgu üretilemedi ({err.last_code})"}
    except LlmUnavailableError as err:
        # Model yanıt vermedi ya da ayrıştırılamayan çıktı verdi; kullanıcı arayüzde hata görürdü.
        rec |= {"outcome": "llm_error", "detail": (str(err).splitlines() or [repr(err)])[0][:200]}
    rec |= {"model_calls": gen.calls, "repairs": repairs, "ms": round((time.perf_counter() - started) * 1000)}
    con.close()
    return rec


class _FallbackCounter(logging.Handler):
    """Model zincirinde bir sonraki modele geçişleri sayar (kota/yoğunluk)."""

    def __init__(self):
        super().__init__()
        self.count = 0

    def emit(self, record):
        if "kullanılamadı" in record.getMessage():
            self.count += 1


async def main() -> None:
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")
    args = sys.argv[1:]
    flags = {"values": "--values" in args, "glossary": "--glossary" in args, "no_loop": "--no-loop" in args}
    only = next((a.split("=", 1)[1].split(",") for a in args if a.startswith("--only=")), None)
    sleep = float(next((a.split("=", 1)[1] for a in args if a.startswith("--sleep=")), "4"))
    label = next((a.split("=", 1)[1] for a in args if a.startswith("--label=")), None) or "-".join(
        ["eval"] + [k for k, v in flags.items() if v]
    )
    cases = [c for c in CASES if only is None or c.id in only]

    # Kullanıcının sözlüğü veri setine aittir: o veri setinin bütün terimleri her soruyla gider.
    glossaries: dict[object, list[GlossaryEntry]] = {}
    for c in CASES:
        for term, definition in c.glossary:
            entries = glossaries.setdefault(c.dataset, [])
            if all(e.term != term for e in entries):
                entries.append(GlossaryEntry(term=term, definition=definition))

    fallback = _FallbackCounter()
    logging.getLogger("insightflow.llm").addHandler(fallback)
    gen = CountingGenerator(GeminiSqlGenerator(settings.gemini_api_key or "", settings.gemini_model_list))
    print(f"{label}: {len(cases)} soru · {flags} · modeller {settings.gemini_model_list}")
    records = []
    for i, case in enumerate(cases):
        if i:
            await asyncio.sleep(sleep)  # ücretsiz katmanın dakika başı sınırına takılmamak için
        rec = await run_case(gen, case, flags, glossaries.get(case.dataset, []) if flags["glossary"] else [])
        records.append(rec)
        mark = "✓" if rec["outcome"] in ("correct", "correct_refusal") else "✗"
        print(f"{mark} {case.id} {case.question}\n   {rec['outcome']} · {rec['detail']} · çağrı={rec['model_calls']} onarım={rec['repairs']} · {rec['ms']} ms")
        if mark == "✗" and rec.get("sql"):
            print("   " + rec["sql"].replace("\n", " ")[:300])

    def tally(rs: list[dict]) -> dict:
        out = {k: sum(r["outcome"] == k for r in rs) for k in
               ("correct", "wrong", "false_refusal", "correct_refusal", "answered_unanswerable", "error", "unsafe", "llm_error")}
        out["total"] = len(rs)
        out["accurate"] = out["correct"] + out["correct_refusal"]
        return out

    summary = {
        "all": tally(records),
        "glossary_cases": tally([r for r in records if r["glossary_case"]]),
        "other_cases": tally([r for r in records if not r["glossary_case"]]),
        "model_calls": sum(r["model_calls"] for r in records),
        "repairs": sum(r["repairs"] for r in records),
        "questions_needing_loop": sum(r["model_calls"] > 1 or r["repairs"] > 0 for r in records),
        "model_fallbacks": fallback.count,
        "busy_retries": gen.busy_retries,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    report = {
        "label": label,
        "date": dt.date.today().isoformat(),
        "flags": flags,
        "models": settings.gemini_model_list,
        "summary": summary,
        "records": records,
    }
    (OUT / f"{label}.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nÖZET: {json.dumps(summary, ensure_ascii=False)}\n→ {OUT / f'{label}.json'}")


if __name__ == "__main__":
    asyncio.run(main())
