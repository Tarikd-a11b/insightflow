"""Takılan model soruyu sonsuza dek bekletmemeli: çağrı süresi aşılınca sıradaki model, bütçe bitince hata."""

import asyncio
import time

import pytest

from insightflow.llm import GeminiSqlGenerator, LlmUnavailableError, QueryContext
from insightflow.schemas import ColumnSchema, LlmSqlOutput

GOOD = LlmSqlOutput(answerable=True, sql="SELECT 1", explanation="ok", chart="kpi", reason="")


class FakeModels:
    def __init__(self, delays: dict[str, float]):
        self.delays = delays
        self.calls: list[str] = []

    async def generate_content(self, model, contents, config):
        self.calls.append(model)
        await asyncio.sleep(self.delays.get(model, 0))
        return type("R", (), {"parsed": GOOD, "text": GOOD.model_dump_json()})()


def make(delays, models, call_timeout, budget):
    gen = GeminiSqlGenerator("test-key", models, call_timeout=call_timeout, budget=budget)
    fake = FakeModels(delays)
    gen._client = type("C", (), {"aio": type("A", (), {"models": fake})()})()
    return gen, fake


CTX = QueryContext("total?", [ColumnSchema(name="a", type="DOUBLE")])


def test_slow_model_is_skipped_for_the_next_one():
    gen, fake = make({"slow": 5}, ["slow", "fast"], call_timeout=0.2, budget=10)
    started = time.monotonic()
    out = asyncio.run(gen.generate(CTX))
    assert out.sql == "SELECT 1" and fake.calls == ["slow", "fast"]
    assert time.monotonic() - started < 2


def test_budget_stops_the_chain():
    gen, fake = make({"a": 5, "b": 5, "c": 5}, ["a", "b", "c"], call_timeout=1.5, budget=2)
    started = time.monotonic()
    with pytest.raises(LlmUnavailableError):
        asyncio.run(gen.generate(CTX))
    assert time.monotonic() - started < 3.5
    assert "c" not in fake.calls
