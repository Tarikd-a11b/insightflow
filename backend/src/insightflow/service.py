"""Soru → doğrulanmış SQL akışı.

Doğrulayıcının reddettiği SQL kullanıcıya hiç gösterilmez: ret nedeni modele geri beslenir ve
yeni sorgu istenir (en fazla MAX_VALIDATION_ROUNDS tur). Tarayıcıdaki çalışma hatalarının
onarımı ise istemci tarafından /repair ile yürütülür.
"""

from __future__ import annotations

import logging
import time

import sqlglot
from sqlglot import exp

from insightflow.llm import PreviousAttempt, QueryContext, SqlGenerator
from insightflow.sanitize import sanitize_error
from insightflow.schemas import SqlAnswer, Unanswerable
from insightflow.validator import UnsafeSqlError, validate_sql

log = logging.getLogger(__name__)

MAX_VALIDATION_ROUNDS = 3


def reads_table(sql: str) -> bool:
    """SQL gerçek bir tabloyu (CTE değil) okuyor mu? Okumuyorsa sonuç veriden değil modelin yazdığı sabitlerden gelir."""
    root = sqlglot.parse_one(sql, read="duckdb")
    ctes = {cte.alias_or_name.lower() for cte in root.find_all(exp.CTE)}
    return any(t.name.lower() not in ctes for t in root.find_all(exp.Table))


class SqlGenerationFailed(RuntimeError):
    def __init__(self, last_code: str):
        super().__init__("Güvenli bir sorgu üretilemedi.")
        self.last_code = last_code


async def answer(
    generator: SqlGenerator,
    ctx: QueryContext,
    previous: PreviousAttempt | None = None,
    max_rounds: int = MAX_VALIDATION_ROUNDS,
) -> SqlAnswer | Unanswerable:
    """`max_rounds=1` geri besleme döngüsünü kapatır (yalnızca değerlendirmedeki ablation için; API hep varsayılanı kullanır)."""
    if previous is not None:
        # İstemci zaten temizliyor; sunucu tarafında da temizlemek savunmayı istemciye bağımlı bırakmaz.
        previous = PreviousAttempt(sql=previous.sql, error=sanitize_error(previous.error))

    last_code = "unknown"
    for round_no in range(1, max_rounds + 1):
        started = time.perf_counter()
        output = await generator.generate(ctx, previous, attempt=round_no)
        elapsed_ms = round((time.perf_counter() - started) * 1000)

        if not output.answerable:
            log.info("yanıtlanamaz soru, tur=%d, %d ms", round_no, elapsed_ms)
            fallback = "This question can't be answered with the available columns." if ctx.language == "en" else "Bu soru mevcut sütunlarla yanıtlanamıyor."
            return Unanswerable(reason=output.reason or fallback, off_topic=bool(getattr(output, "off_topic", False)))

        try:
            validated = validate_sql(output.sql, ctx.extra_table_names)
        except UnsafeSqlError as err:
            last_code = err.code
            log.warning("doğrulama reddi, tur=%d, kod=%s, sql=%r", round_no, err.code, output.sql[:500])
            previous = PreviousAttempt(sql=output.sql, error=f"Güvenlik doğrulaması reddetti: {err}")
            continue

        log.info("sql üretildi, tur=%d, %d ms, sql=%r", round_no, elapsed_ms, validated.sql[:500])
        return SqlAnswer(
            sql=validated.sql,
            explanation=output.explanation,
            chart=output.chart,
            limited=validated.limited,
            uses_data=reads_table(validated.sql),
        )

    raise SqlGenerationFailed(last_code)
