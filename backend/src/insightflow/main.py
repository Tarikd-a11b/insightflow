import logging
from functools import lru_cache

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from insightflow.config import settings
from insightflow.llm import GeminiSqlGenerator, LlmUnavailableError, PreviousAttempt, QueryContext, SqlGenerator, Summarizer
from insightflow.ratelimit import SlidingWindowLimiter
from insightflow.schemas import (
    GlossaryDefineAnswer,
    GlossaryDefineRequest,
    GlossaryDefinition,
    QueryPayload,
    RepairRequest,
    SqlAnswer,
    SqlRequest,
    SummaryAnswer,
    SummaryRequest,
    Unanswerable,
)
from insightflow.service import SqlGenerationFailed, answer
from insightflow.summary import NotAggregatedError, compose_summary, ensure_aggregated

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

app = FastAPI(
    title="InsightFlow API",
    description="Durumsuz API: doğal dil soru + tablo şeması alır, doğrulanmış DuckDB SQL döner. "
    "Veri satırı kabul etmez ve saklamaz.",
    version="0.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

limiter = SlidingWindowLimiter(settings.rate_limit_requests, settings.rate_limit_window_seconds)


@lru_cache
def _gemini() -> GeminiSqlGenerator:
    return GeminiSqlGenerator(
        settings.gemini_api_key or "",
        settings.gemini_model_list,
        call_timeout=settings.llm_call_timeout_seconds,
        budget=settings.llm_budget_seconds,
    )


def get_generator() -> SqlGenerator:
    if not settings.gemini_api_key:
        raise HTTPException(503, "Yapay zekâ servisi yapılandırılmamış (GEMINI_API_KEY yok).")
    return _gemini()


def client_key(request: Request) -> str:
    # Render/Vercel gibi vekil sunucuların arkasında gerçek istemci ilk X-Forwarded-For adresidir.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _lang(request: Request) -> str:
    """Gövdeyi okumadan önce çalışan kontroller (ör. hız sınırı) için dil: istemci Accept-Language gönderir."""
    return "en" if request.headers.get("accept-language", "").lower().startswith("en") else "tr"


def _msg(lang: str, tr: str, en: str) -> str:
    return en if lang == "en" else tr


UNAVAILABLE = (
    "Yapay zekâ servisine şu an ulaşılamıyor. Biraz sonra tekrar deneyin.",
    "The AI service can't be reached right now. Please try again shortly.",
)


def rate_limited(request: Request) -> None:
    retry_after = limiter.check(client_key(request))
    if retry_after is not None:
        minutes = int(retry_after // 60) + 1
        raise HTTPException(
            429,
            _msg(
                _lang(request),
                f"Çok fazla soru gönderildi. {minutes} dakika sonra tekrar deneyin.",
                f"Too many questions sent. Please try again in {minutes} minute{'s' if minutes > 1 else ''}.",
            ),
            headers={"Retry-After": str(int(retry_after) + 1)},
        )


async def _run(generator: SqlGenerator, ctx: QueryContext, previous: PreviousAttempt | None = None) -> SqlAnswer | Unanswerable:
    try:
        return await answer(generator, ctx, previous)
    except SqlGenerationFailed as err:
        raise HTTPException(
            422,
            _msg(
                ctx.language,
                "Bu soru için güvenli bir sorgu üretilemedi. Soruyu farklı ifade etmeyi deneyin.",
                "Couldn't produce a safe query for this question. Try rephrasing it.",
            ),
        ) from err
    except LlmUnavailableError as err:
        raise HTTPException(502, _msg(ctx.language, *UNAVAILABLE)) from err


def _context(body: QueryPayload) -> QueryContext:
    return QueryContext(body.question, body.columns, body.history, body.tables, body.relationships, body.glossary, body.language)


@app.get("/health")
def health() -> dict[str, object]:
    return {"status": "ok", "llm_configured": settings.gemini_api_key is not None}


@app.post("/sql", response_model=SqlAnswer | Unanswerable, dependencies=[Depends(rate_limited)])
async def generate_sql(body: SqlRequest, generator: SqlGenerator = Depends(get_generator)):
    return await _run(generator, _context(body))


def get_summarizer() -> Summarizer:
    if not settings.gemini_api_key:
        raise HTTPException(503, "Yapay zekâ servisi yapılandırılmamış (GEMINI_API_KEY yok).")
    return _gemini()


@app.post("/summary", response_model=SummaryAnswer, dependencies=[Depends(rate_limited)])
async def summarize(body: SummaryRequest, summarizer: Summarizer = Depends(get_summarizer)):
    try:
        ensure_aggregated(body.sql, body.tables)
    except NotAggregatedError as err:
        raise HTTPException(422, str(err)) from err
    try:
        out = await summarizer.summarize(body.question, body.columns, body.rows, language=body.language)
    except LlmUnavailableError as err:
        raise HTTPException(502, _msg(body.language, *UNAVAILABLE)) from err
    points = [p.strip() for p in out.points if p.strip()][:3]
    recommendations = [r.strip() for r in out.recommendations if r.strip()][:2]
    return SummaryAnswer(
        summary=compose_summary(out.headline, points, out.caveat, out.insight, recommendations),
        headline=out.headline.strip(),
        points=points,
        caveat=out.caveat.strip(),
        insight=out.insight.strip(),
        recommendations=recommendations,
    )


def get_definer() -> GeminiSqlGenerator:
    if not settings.gemini_api_key:
        raise HTTPException(503, "Yapay zekâ servisi yapılandırılmamış (GEMINI_API_KEY yok).")
    return _gemini()


@app.post("/glossary/define", response_model=GlossaryDefineAnswer, dependencies=[Depends(rate_limited)])
async def define_glossary(body: GlossaryDefineRequest, definer=Depends(get_definer)):
    try:
        entries = await definer.define_terms(body.terms, body.columns, body.tables, language=body.language)
    except LlmUnavailableError as err:
        raise HTTPException(502, _msg(body.language, *UNAVAILABLE)) from err
    known = {c.name for c in body.columns} | {c.name for t in body.tables for c in t.columns}
    wanted = {t.casefold(): t for t in body.terms}
    out: list[GlossaryDefinition] = []
    seen: set[str] = set()
    for e in entries:
        term, definition = e.term.strip()[:40], e.definition.strip()[:300]
        key = term.casefold()
        if len(term) < 2 or len(definition) < 3 or key in seen:
            continue
        if wanted and key not in wanted:
            continue  # istenmeyen terim ekleme
        seen.add(key)
        # Model şemada olmayan sütun yazdıysa ayıkla (uydurma sütun arayüzde gösterilmesin).
        out.append(GlossaryDefinition(term=wanted.get(key, term), definition=definition, columns=[c for c in e.columns if c in known]))
    return GlossaryDefineAnswer(entries=out[: max(len(body.terms), 6)])


@app.post("/repair", response_model=SqlAnswer | Unanswerable, dependencies=[Depends(rate_limited)])
async def repair_sql(body: RepairRequest, generator: SqlGenerator = Depends(get_generator)):
    previous = PreviousAttempt(sql=body.sql, error=body.error)
    return await _run(generator, _context(body), previous)
