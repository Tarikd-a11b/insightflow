import pytest
from fastapi.testclient import TestClient

from insightflow import main
from insightflow.ratelimit import SlidingWindowLimiter
from insightflow.schemas import LlmSummaryOutput
from insightflow.summary import NotAggregatedError, compose_summary, ensure_aggregated, summary_facts

AGGREGATED = {
    "group_by": 'SELECT "kategori", SUM("toplam_tutar") AS ciro FROM data GROUP BY 1 ORDER BY 2 DESC LIMIT 10',
    "global_agg": "SELECT COUNT(*) AS n, AVG(toplam_tutar) AS ort FROM data",
    "cte_then_select": "WITH a AS (SELECT sehir, SUM(toplam_tutar) t FROM data GROUP BY 1) SELECT * FROM a ORDER BY t DESC",
    "subquery_agg": "SELECT * FROM (SELECT kanal, COUNT(*) n FROM data GROUP BY kanal) q",
    "union_both_agg": "SELECT 'a' k, COUNT(*) FROM data UNION ALL SELECT 'b', SUM(adet) FROM data",
    "window_over_group": "SELECT ay, t, t - LAG(t) OVER (ORDER BY ay) FROM (SELECT date_trunc('month', d) ay, SUM(x) t FROM data GROUP BY 1)",
}

RAW = {
    "plain_select": "SELECT * FROM data",
    "filtered_rows": "SELECT musteri_id, tutar FROM data WHERE tutar > 100",
    "window_only": "SELECT sehir, SUM(toplam_tutar) OVER (PARTITION BY sehir) FROM data",
    "agg_in_where_subquery": "SELECT * FROM data WHERE toplam_tutar > (SELECT AVG(toplam_tutar) FROM data)",
    "union_one_raw": "SELECT 'a', COUNT(*) FROM data UNION ALL SELECT sehir, adet FROM data",
    "scalar_subquery_column": "SELECT sehir, (SELECT COUNT(*) FROM data) FROM data",
    "unsafe": "SELECT * FROM read_csv('x.csv')",
}


@pytest.mark.parametrize("sql", AGGREGATED.values(), ids=AGGREGATED.keys())
def test_aggregated_sql_is_accepted(sql):
    ensure_aggregated(sql)


@pytest.mark.parametrize("sql", RAW.values(), ids=RAW.keys())
def test_row_level_sql_is_rejected(sql):
    with pytest.raises(NotAggregatedError):
        ensure_aggregated(sql)


class FakeSummarizer:
    def __init__(self):
        self.calls = []

    async def summarize(self, question, columns, rows, language="tr"):
        self.calls.append((question, columns, rows))
        self.language = language
        return LlmSummaryOutput(
            headline="Elektronik %83 payla ilk sırada.",
            points=["Elektronik, Giyim'in 4,8 katı.", " ", "a", "b"],
            caveat="Yalnızca 2 kategori var.",
            insight="Ciro tek kategoriye bağımlı; Elektronik'teki bir düşüş tüm işletmeyi etkiler.",
            recommendations=["Giyim'de kampanya test edin.", " ", "Elektronik stoklarını izleyin.", "fazla"],
        )


@pytest.fixture
def client():
    main.limiter = SlidingWindowLimiter(100, 60)
    fake = FakeSummarizer()
    main.app.dependency_overrides[main.get_summarizer] = lambda: fake
    yield TestClient(main.app), fake
    main.app.dependency_overrides.clear()


BODY = {
    "question": "Kategori bazında ciro?",
    "sql": AGGREGATED["group_by"],
    "columns": ["kategori", "ciro"],
    "rows": [["Elektronik", 3078642.31], ["Giyim", 642596.71]],
}


def test_summary_endpoint(client):
    c, fake = client
    res = c.post("/summary", json=BODY)
    assert res.status_code == 200
    data = res.json()
    assert data["summary"].startswith("Elektronik")
    assert data["headline"] == "Elektronik %83 payla ilk sırada."
    # Boş maddeler atılır, en fazla 3 madde kalır.
    assert data["points"] == ["Elektronik, Giyim'in 4,8 katı.", "a", "b"]
    assert data["caveat"] == "Yalnızca 2 kategori var."
    assert "• a" in data["summary"] and "⚠ Yalnızca 2 kategori var." in data["summary"]
    assert fake.calls[0][2] == BODY["rows"]
    # Analiz ve öneriler ayrı alanlarda; boş öneri atılır, en fazla 2 kalır.
    assert data["insight"].startswith("Ciro tek kategoriye")
    assert data["recommendations"] == ["Giyim'de kampanya test edin.", "Elektronik stoklarını izleyin."]
    lines = data["summary"].splitlines()
    assert lines.index("◆ " + data["insight"]) < lines.index("➜ Giyim'de kampanya test edin.") < lines.index("⚠ Yalnızca 2 kategori var.")


def test_compose_summary_skips_empty_parts():
    assert compose_summary("Başlık.", [], "") == "Başlık."
    assert compose_summary("Başlık.", [], "", " ", ["", " "]) == "Başlık."


def test_summary_prompt_allows_analysis_only_in_its_own_fields():
    from insightflow.summary import SUMMARY_PROMPT, summary_prompt

    assert "insight" in SUMMARY_PROMPT and "recommendations" in SUMMARY_PROMPT
    assert "YASAK" not in SUMMARY_PROMPT
    assert "insight and recommendations in English" in summary_prompt("en")


def test_summary_facts_category_shares():
    facts = summary_facts(["kategori", "ciro"], [["A", 60], ["B", 30], ["C", 6], ["D", 4]])
    (m,) = facts["measures"]
    assert facts["label_column"] == "kategori" and facts["label_is_time"] is False
    assert m["max"] == {"label": "A", "value": 60} and m["min"] == {"label": "D", "value": 4}
    assert m["total"] == 100 and m["top_share_pct"] == 60 and m["top3_share_pct"] == 96
    assert m["max_to_min_ratio"] == 15


def test_summary_facts_time_series_change_and_no_shares():
    facts = summary_facts(["ay", "ciro"], [["2025-01-01", 100], ["2025-02-01", 120], ["2025-03-01", 90]])
    (m,) = facts["measures"]
    assert facts["label_is_time"] is True
    assert m["first"]["value"] == 100 and m["last"]["value"] == 90
    assert m["change_first_to_last_pct"] == -10
    assert m["periods_up"] == 1 and m["periods_down"] == 1
    assert "top_share_pct" not in m  # zamanın payı anlamsız


def test_summary_facts_rates_are_not_summed():
    facts = summary_facts(["kanal", "iade_orani"], [["Web", 0.12], ["Mağaza", 0.05]])
    (m,) = facts["measures"]
    assert m["looks_like_rate_0_1"] is True and "total" not in m


def test_summary_content_includes_facts():
    import json

    from insightflow.llm import build_summary_content

    payload = json.loads(build_summary_content("q", BODY["columns"], BODY["rows"]))
    assert payload["facts"]["measures"][0]["column"] == "ciro"


def test_summary_rejects_raw_rows_without_calling_model(client):
    c, fake = client
    res = c.post("/summary", json={**BODY, "sql": RAW["plain_select"]})
    assert res.status_code == 422
    assert fake.calls == []


@pytest.mark.parametrize(
    "patch",
    [
        {"rows": [["x", 1]] * 21},
        {"columns": [f"c{i}" for i in range(9)], "rows": [[1] * 9]},
        {"rows": [["Elektronik"]]},
        {"rows": [["a" * 121, 1]]},
        {"rows": [[{"nested": 1}, 1]]},
    ],
    ids=["too_many_rows", "too_many_columns", "ragged_row", "long_text", "nested_value"],
)
def test_summary_payload_limits(client, patch):
    c, fake = client
    res = c.post("/summary", json={**BODY, **patch})
    assert res.status_code == 422
    assert fake.calls == []


def test_join_summary_requires_aggregation_on_every_real_table():
    ensure_aggregated(
        "SELECT m.segment, SUM(d.tutar) AS ciro FROM data d JOIN musteriler m ON d.musteri_id = m.musteri_id GROUP BY 1",
        ["musteriler"],
    )
    with pytest.raises(NotAggregatedError):
        ensure_aggregated("SELECT m.sehir, d.tutar FROM data d JOIN musteriler m ON d.musteri_id = m.musteri_id", ["musteriler"])
    with pytest.raises(NotAggregatedError):
        # Ek tablodan ham satırlar UNION koluyla sızdırılamaz.
        ensure_aggregated("SELECT 'x', COUNT(*) FROM data UNION ALL SELECT sehir, 1 FROM musteriler", ["musteriler"])

def test_summary_language_is_passed_to_the_model(client):
    c, fake = client
    c.post("/summary", json={**BODY, "language": "en"})
    assert fake.language == "en"
    c.post("/summary", json=BODY)
    assert fake.language == "tr"


class FakeDefiner:
    def __init__(self, entries):
        self.entries = entries
        self.calls = []

    async def define_terms(self, terms, columns, tables, language="tr"):
        self.calls.append((terms, [c.name for c in columns], language))
        return self.entries


def test_glossary_define_filters_unknown_columns_and_unrequested_terms():
    from insightflow.schemas import GlossaryDefinition

    main.limiter = SlidingWindowLimiter(100, 60)
    fake = FakeDefiner([
        GlossaryDefinition(term="ciro", definition="Toplam gelir; burada toplam_tutar toplamı.", columns=["toplam_tutar", "uydurma"]),
        GlossaryDefinition(term="başka", definition="İstenmedi.", columns=[]),
    ])
    main.app.dependency_overrides[main.get_definer] = lambda: fake
    try:
        res = TestClient(main.app).post(
            "/glossary/define",
            json={"terms": ["Ciro"], "columns": [{"name": "toplam_tutar", "type": "DOUBLE"}], "language": "en"},
        )
    finally:
        main.app.dependency_overrides.clear()
    assert res.status_code == 200
    assert res.json() == {"entries": [{"term": "Ciro", "definition": "Toplam gelir; burada toplam_tutar toplamı.", "columns": ["toplam_tutar"]}]}
    assert fake.calls == [(["Ciro"], ["toplam_tutar"], "en")]


def test_glossary_define_suggests_when_no_terms():
    from insightflow.schemas import GlossaryDefinition

    main.limiter = SlidingWindowLimiter(100, 60)
    fake = FakeDefiner([GlossaryDefinition(term=f"t{i}", definition="tanım metni", columns=[]) for i in range(9)])
    main.app.dependency_overrides[main.get_definer] = lambda: fake
    try:
        res = TestClient(main.app).post("/glossary/define", json={"columns": [{"name": "x", "type": "INTEGER"}]})
    finally:
        main.app.dependency_overrides.clear()
    assert len(res.json()["entries"]) == 6
