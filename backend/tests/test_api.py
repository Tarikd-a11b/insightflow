import json

import pytest
from fastapi.testclient import TestClient

from insightflow import main
from insightflow.llm import PreviousAttempt, QueryContext, build_user_content, strip_code_fence, term_in_text
from insightflow.ratelimit import SlidingWindowLimiter
from insightflow.sanitize import sanitize_error
from insightflow.schemas import ColumnSchema, LlmSqlOutput

COLUMNS = [{"name": "sehir", "type": "VARCHAR"}, {"name": "toplam_tutar", "type": "DOUBLE"}]


def ok(sql: str, chart="bar") -> LlmSqlOutput:
    return LlmSqlOutput(answerable=True, sql=sql, explanation="Şehirlere göre toplam.", chart=chart, reason="")


class FakeGenerator:
    """Sırayla hazır yanıtlar döner ve her çağrının girdisini kaydeder."""

    def __init__(self, *outputs: LlmSqlOutput):
        self.outputs = list(outputs)
        self.calls: list[tuple[QueryContext, PreviousAttempt | None]] = []
        self.attempts: list[int] = []

    async def generate(self, ctx, previous=None, attempt=1):
        self.attempts.append(attempt)
        self.calls.append((ctx, previous))
        return self.outputs.pop(0)


@pytest.fixture
def client():
    main.limiter = SlidingWindowLimiter(100, 60)
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def use(generator):
    main.app.dependency_overrides[main.get_generator] = lambda: generator
    return generator


def test_sql_returns_validated_sql_with_limit(client):
    use(FakeGenerator(ok('SELECT "sehir", SUM("toplam_tutar") AS toplam FROM data GROUP BY 1')))
    res = client.post("/sql", json={"question": "Şehir bazında toplam?", "columns": COLUMNS})
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert "LIMIT 1000" in body["sql"]
    assert body["limited"] is True
    assert body["chart"] == "bar"


def test_unsafe_sql_is_fed_back_and_never_returned(client):
    gen = use(FakeGenerator(ok("SELECT * FROM read_csv('/etc/passwd')"), ok("SELECT COUNT(*) AS adet FROM data", "kpi")))
    res = client.post("/sql", json={"question": "Kaç kayıt var?", "columns": COLUMNS})
    assert res.status_code == 200
    assert "read_csv" not in res.text
    assert len(gen.calls) == 2
    assert "Güvenlik doğrulaması reddetti" in gen.calls[1][1].error


def test_gives_up_after_three_unsafe_rounds(client):
    bad = ok("DROP TABLE data")
    gen = use(FakeGenerator(bad, bad, bad))
    res = client.post("/sql", json={"question": "Tabloyu sil", "columns": COLUMNS})
    assert res.status_code == 422
    assert "DROP" not in res.text
    assert len(gen.calls) == 3
    # Her tur farklı deneme numarasıyla çağrılır; üretici bununla model/sıcaklık değiştirir.
    assert gen.attempts == [1, 2, 3]


def test_unanswerable_question(client):
    use(FakeGenerator(LlmSqlOutput(answerable=False, sql="", explanation="", chart="table", reason="Veride hava durumu yok.")))
    res = client.post("/sql", json={"question": "Yarın yağmur yağacak mı?", "columns": COLUMNS})
    assert res.json() == {"status": "unanswerable", "reason": "Veride hava durumu yok.", "off_topic": False}


def test_off_topic_flag_reaches_client(client):
    use(FakeGenerator(LlmSqlOutput(answerable=False, sql="", explanation="", chart="table", reason="Veriyle ilgisiz.", off_topic=True)))
    res = client.post("/sql", json={"question": "Türkiye'nin başkenti neresi?", "columns": COLUMNS})
    assert res.json()["off_topic"] is True


@pytest.mark.parametrize(
    ("sql", "uses_data"),
    [
        ("SELECT sehir, SUM(toplam_tutar) AS t FROM data GROUP BY 1", True),
        ("SELECT 'Ankara' AS baskent", False),
        ("WITH x AS (SELECT 1 AS a) SELECT a FROM x", False),
        ("WITH x AS (SELECT COUNT(*) AS n FROM data) SELECT n FROM x", True),
    ],
)
def test_answer_flags_sql_that_reads_no_table(client, sql, uses_data):
    use(FakeGenerator(ok(sql, chart="table")))
    res = client.post("/sql", json={"question": "Bir soru", "columns": COLUMNS})
    assert res.status_code == 200
    assert res.json()["uses_data"] is uses_data


def test_prompt_forbids_answering_from_general_knowledge():
    from insightflow.llm import system_prompt

    for lang in ("tr", "en"):
        prompt = system_prompt(lang)
        assert "KENDİ BİLGİNLE CEVAP VERME" in prompt
        assert "off_topic=true" in prompt


def test_repair_sanitizes_error_before_llm(client):
    gen = use(FakeGenerator(ok('SELECT CAST("sehir" AS VARCHAR) FROM data')))
    res = client.post(
        "/repair",
        json={
            "question": "Şehirler",
            "columns": COLUMNS,
            "sql": 'SELECT CAST("sehir" AS INTEGER) FROM data',
            "error": "Conversion Error: Could not convert string 'Ahmet Yılmaz' to INT32",
            "attempt": 1,
        },
    )
    assert res.status_code == 200
    sent_error = gen.calls[0][1].error
    assert "Ahmet" not in sent_error
    assert "INT32" in sent_error


def test_repair_attempt_is_capped(client):
    use(FakeGenerator())
    res = client.post(
        "/repair", json={"question": "x?", "columns": COLUMNS, "sql": "SELECT 1", "error": "e", "attempt": 4}
    )
    assert res.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {"question": "", "columns": COLUMNS},
        {"question": "a" * 501, "columns": COLUMNS},
        {"question": "Soru?", "columns": []},
        {"question": "Soru?", "columns": [{"name": "a\nb", "type": "VARCHAR"}]},
        {"question": "Soru?", "columns": [{"name": "a", "type": "VARCHAR'; DROP"}]},
        {"question": "Soru?", "columns": COLUMNS, "rows": [["İstanbul", 1]]},
    ],
    ids=["empty_question", "long_question", "no_columns", "control_char", "bad_type", "extra_rows_ignored"],
)
def test_input_validation(client, payload):
    gen = use(FakeGenerator(ok("SELECT 1 AS x FROM data")))
    res = client.post("/sql", json=payload)
    if "rows" in payload:
        # Fazladan alanlar kabul edilir ama modele asla iletilmez.
        assert res.status_code == 200
        assert "İstanbul" not in build_user_content(gen.calls[0][0])
    else:
        assert res.status_code == 422


def test_rate_limit(client):
    main.limiter = SlidingWindowLimiter(2, 60)
    use(FakeGenerator(*[ok("SELECT 1 AS x FROM data")] * 3))
    body = {"question": "Soru?", "columns": COLUMNS}
    assert client.post("/sql", json=body).status_code == 200
    assert client.post("/sql", json=body).status_code == 200
    res = client.post("/sql", json=body)
    assert res.status_code == 429
    assert "Retry-After" in res.headers


def test_llm_payload_contains_only_schema_and_question():
    content = json.loads(build_user_content(QueryContext("Toplam?", [ColumnSchema(name="sehir", type="VARCHAR")])))
    assert content == {"columns": [{"name": "sehir", "type": "VARCHAR"}], "question": "Toplam?"}


def test_llm_payload_includes_only_shared_sample_values():
    columns = [
        ColumnSchema(name="islem_turu", type="VARCHAR", values=["Gelir", "Gider"]),
        ColumnSchema(name="tutar_try", type="DOUBLE"),
    ]
    content = json.loads(build_user_content(QueryContext("Net kâr?", columns)))
    assert content["columns"] == [
        {"name": "islem_turu", "type": "VARCHAR", "values": ["Gelir", "Gider"]},
        {"name": "tutar_try", "type": "DOUBLE"},
    ]


@pytest.mark.parametrize(
    "values",
    [["x"] * 13, ["a" * 61], ["satır\nsonu"], [""]],
    ids=["too_many", "too_long", "control_char", "empty_string"],
)
def test_sample_values_are_limited(client, values):
    use(FakeGenerator(ok("SELECT 1 AS x FROM data")))
    res = client.post("/sql", json={"question": "Soru?", "columns": [{"name": "k", "type": "VARCHAR", "values": values}]})
    assert res.status_code == 422


def test_history_is_passed_to_model_without_rows(client):
    gen = use(FakeGenerator(ok("SELECT sehir, SUM(toplam_tutar) AS t FROM data WHERE YEAR(tarih) = 2025 GROUP BY 1")))
    history = [{"question": "Şehir bazında ciro?", "sql": "SELECT sehir, SUM(toplam_tutar) AS t FROM data GROUP BY 1"}]
    res = client.post("/sql", json={"question": "Sadece 2025", "columns": COLUMNS, "history": history})
    assert res.status_code == 200
    content = json.loads(build_user_content(gen.calls[0][0]))
    assert content["history"] == history
    assert set(content) == {"columns", "question", "history"}


def test_history_is_limited(client):
    use(FakeGenerator(ok("SELECT 1 AS x FROM data")))
    item = {"question": "Soru?", "sql": "SELECT 1"}
    assert client.post("/sql", json={"question": "Soru?", "columns": COLUMNS, "history": [item] * 4}).status_code == 422
    assert client.post("/sql", json={"question": "Soru?", "columns": COLUMNS, "history": [{"question": "x?", "sql": "S" * 4001}]}).status_code == 422


TABLES = [{"name": "musteriler", "columns": [{"name": "musteri_id", "type": "VARCHAR"}, {"name": "segment", "type": "VARCHAR"}]}]
ORDERS = [{"name": "musteri_id", "type": "VARCHAR"}, {"name": "tutar", "type": "DOUBLE"}]
RELS = [{"left": "data.musteri_id", "right": "musteriler.musteri_id"}]


def test_join_question_passes_tables_and_relationships(client):
    gen = use(FakeGenerator(ok("SELECT m.segment, SUM(d.tutar) AS t FROM data d JOIN musteriler m ON d.musteri_id = m.musteri_id GROUP BY 1")))
    res = client.post("/sql", json={"question": "Segment bazında ciro?", "columns": ORDERS, "tables": TABLES, "relationships": RELS})
    assert res.status_code == 200, res.text
    content = json.loads(build_user_content(gen.calls[0][0]))
    assert content["tables"] == TABLES
    assert content["relationships"] == RELS


def test_sql_on_undeclared_table_is_rejected_and_fed_back(client):
    join = "SELECT m.segment FROM data d JOIN musteriler m ON d.musteri_id = m.musteri_id"
    gen = use(FakeGenerator(ok(join), ok(join), ok(join)))
    res = client.post("/sql", json={"question": "Segment?", "columns": ORDERS})
    assert res.status_code == 422
    assert "musteriler" in gen.calls[1][1].error


@pytest.mark.parametrize(
    "patch",
    [
        {"tables": [{"name": "data", "columns": ORDERS}]},
        {"tables": [{"name": "Müşteri Listesi", "columns": ORDERS}]},
        {"tables": [TABLES[0], TABLES[0]]},
        {"tables": [{"name": f"t{i}", "columns": ORDERS} for i in range(5)]},
        {"tables": TABLES, "relationships": [{"left": "data.musteri_id", "right": "siparisler.musteri_id"}]},
        {"tables": TABLES, "relationships": [{"left": "data.yok", "right": "musteriler.musteri_id"}]},
    ],
    ids=["primary_name", "invalid_name", "duplicate", "too_many", "unknown_rel_table", "unknown_rel_column"],
)
def test_table_payload_validation(client, patch):
    use(FakeGenerator(ok("SELECT 1 AS x FROM data")))
    res = client.post("/sql", json={"question": "Soru?", "columns": ORDERS, **patch})
    assert res.status_code == 422


def test_sliding_window_expires():
    now = [0.0]
    limiter = SlidingWindowLimiter(1, 10, clock=lambda: now[0])
    assert limiter.check("a") is None
    assert limiter.check("a") is not None
    assert limiter.check("b") is None
    now[0] = 10.5
    assert limiter.check("a") is None


@pytest.mark.parametrize(
    "raw, leaked",
    [
        ("Conversion Error: Could not convert string 'Ayşe Kaya' to INT32", "Ayşe"),
        ("Out of Range Error: value 18425075 is out of range for INT16", "18425075"),
        ("Invalid Input Error: date field value out of range: \"2024-13-45\"", None),
        ("Binder Error: Referenced column \"tutar\" not found. Candidate bindings: \"toplam_tutar\"", None),
    ],
)
def test_sanitize_error(raw, leaked):
    cleaned = sanitize_error(raw)
    if leaked:
        assert leaked not in cleaned
    if "Binder" in raw:
        assert '"toplam_tutar"' in cleaned


GLOSSARY = [{"term": "aktif müşteri", "definition": "Son 90 günde en az bir sipariş veren müşteri."}]


def test_glossary_is_passed_to_model(client):
    gen = use(FakeGenerator(ok("SELECT COUNT(*) AS n FROM data")))
    res = client.post("/sql", json={"question": "Kaç aktif müşteri var?", "columns": COLUMNS, "glossary": GLOSSARY})
    assert res.status_code == 200, res.text
    content = json.loads(build_user_content(gen.calls[0][0]))
    assert content["glossary"] == GLOSSARY
    assert set(content) == {"columns", "question", "glossary"}


def test_glossary_reaches_repair(client):
    gen = use(FakeGenerator(ok("SELECT 1 AS x FROM data")))
    body = {"question": "Aktif müşteri?", "columns": COLUMNS, "glossary": GLOSSARY, "sql": "SELECT", "error": "e", "attempt": 1}
    assert client.post("/repair", json=body).status_code == 200
    assert json.loads(build_user_content(gen.calls[0][0], gen.calls[0][1]))["glossary"] == GLOSSARY


def test_empty_glossary_keeps_body_unchanged():
    content = json.loads(build_user_content(QueryContext("Toplam?", [ColumnSchema(name="sehir", type="VARCHAR")], glossary=[])))
    assert "glossary" not in content


@pytest.mark.parametrize(
    "glossary",
    [
        [{"term": "x", "definition": "çok kısa terim"}],
        [{"term": "terim", "definition": "a" * 301}],
        [{"term": "te\nrim", "definition": "kontrol karakteri"}],
        [{"term": f"terim {i}", "definition": "tanım"} for i in range(16)],
        [{"term": "Ciro", "definition": "tanım bir"}, {"term": "ciro", "definition": "tanım iki"}],
    ],
    ids=["short_term", "long_definition", "control_char", "too_many", "duplicate_term"],
)
def test_glossary_validation(client, glossary):
    use(FakeGenerator(ok("SELECT 1 AS x FROM data")))
    res = client.post("/sql", json={"question": "Soru?", "columns": COLUMNS, "glossary": glossary})
    assert res.status_code == 422


@pytest.mark.parametrize(
    "term, text, expected",
    [
        ("büyük sipariş", "Büyük siparişlerin iade oranı nedir?", True),
        ("kampanya dönemi", "Kampanya döneminde kanal bazında ciro", True),
        ("net ciro", "Aylara göre toplam ciro nasıl değişti?", False),
        ("riskli müşteri", "30 günden fazla giriş yapmayan kaç müşteri var?", False),
        ("MRR", "Plan bazında mrr nedir?", True),
        ("net kâr", "Aylık NET KAR nasıl değişti?", True),
        ("İade", "iadeler", True),
    ],
)
def test_term_matching_allows_turkish_suffixes(term, text, expected):
    assert term_in_text(term, text) is expected


def test_only_terms_in_question_or_history_reach_model(client):
    glossary = [
        {"term": "net ciro", "definition": "İade edilmeyen siparişlerin toplamı."},
        {"term": "riskli müşteri", "definition": "30 günden uzun giriş yapmayan müşteri."},
    ]
    gen = use(FakeGenerator(ok("SELECT 1 AS x FROM data"), ok("SELECT 1 AS x FROM data")))
    client.post("/sql", json={"question": "Aylık toplam ciro?", "columns": COLUMNS, "glossary": glossary})
    assert "glossary" not in json.loads(build_user_content(gen.calls[0][0]))
    history = [{"question": "Kaç riskli müşteri var?", "sql": "SELECT 1"}]
    client.post("/sql", json={"question": "Bunu şehre göre kır", "columns": COLUMNS, "glossary": glossary, "history": history})
    sent = json.loads(build_user_content(gen.calls[1][0]))["glossary"]
    assert [g["term"] for g in sent] == ["riskli müşteri"]


@pytest.mark.parametrize(
    "raw",
    ['{"a": 1}', '```json\n{"a": 1}\n```', '```\n{"a": 1}\n```\n', '  ```json{"a": 1}```'],
)
def test_code_fence_is_stripped(raw):
    assert json.loads(strip_code_fence(raw)) == {"a": 1}


# --- Arayüz dili ---


def test_language_reaches_the_generator_and_defaults_to_turkish(client):
    gen = use(FakeGenerator(ok("SELECT COUNT(*) AS n FROM data", "kpi"), ok("SELECT COUNT(*) AS n FROM data", "kpi")))
    client.post("/sql", json={"question": "How many records?", "columns": COLUMNS, "language": "en"})
    client.post("/sql", json={"question": "Kaç kayıt var?", "columns": COLUMNS})
    assert [c[0].language for c in gen.calls] == ["en", "tr"]


def test_unknown_language_is_rejected(client):
    use(FakeGenerator())
    res = client.post("/sql", json={"question": "Kaç kayıt?", "columns": COLUMNS, "language": "de"})
    assert res.status_code == 422


def test_error_messages_follow_the_language(client):
    bad = ok("DROP TABLE data")
    use(FakeGenerator(bad, bad, bad))
    res = client.post("/sql", json={"question": "Drop it", "columns": COLUMNS, "language": "en"})
    assert res.status_code == 422
    assert res.json()["detail"].startswith("Couldn't produce a safe query")


def test_unanswerable_fallback_reason_is_english(client):
    use(FakeGenerator(LlmSqlOutput(answerable=False, sql="", explanation="", chart="table", reason="")))
    res = client.post("/sql", json={"question": "Will it rain?", "columns": COLUMNS, "language": "en"})
    assert res.json()["reason"] == "This question can't be answered with the available columns."


def test_rate_limit_message_uses_accept_language(client):
    main.limiter = SlidingWindowLimiter(1, 60)
    use(FakeGenerator(ok("SELECT COUNT(*) AS n FROM data", "kpi")))
    client.post("/sql", json={"question": "a?", "columns": COLUMNS})
    res = client.post("/sql", json={"question": "b?", "columns": COLUMNS}, headers={"Accept-Language": "en"})
    assert res.status_code == 429
    assert res.json()["detail"].startswith("Too many questions")


def test_english_note_is_only_added_for_english():
    from insightflow.llm import LANGUAGE_NOTE, SYSTEM_PROMPT

    assert "tr" not in LANGUAGE_NOTE
    assert "İngilizce" in LANGUAGE_NOTE["en"] and LANGUAGE_NOTE["en"] not in SYSTEM_PROMPT


def test_english_prompt_and_schema_do_not_ask_for_turkish():
    from insightflow.llm import SYSTEM_PROMPT, system_prompt
    from insightflow.schemas import LlmSqlOutputEn, LlmSummaryOutputEn
    from insightflow.summary import SUMMARY_PROMPT, summary_prompt

    assert system_prompt("tr") == SYSTEM_PROMPT and summary_prompt("tr") == SUMMARY_PROMPT
    en_texts = [system_prompt("en"), summary_prompt("en"), str(LlmSqlOutputEn.model_json_schema()), str(LlmSummaryOutputEn.model_json_schema())]
    for text in en_texts:
        assert "Türkçe cümle" not in text and "Türkçe bir özet" not in text and "Türkçe yönetici" not in text
        assert "Türkçe biçimde" not in text and "Türkçe, snake_case" not in text


def test_english_payload_names_the_answer_language():
    import json

    from insightflow.llm import QueryContext, build_user_content

    base = dict(question="total?", columns=[ColumnSchema(name="a", type="DOUBLE")])
    assert "answer_language" not in json.loads(build_user_content(QueryContext(**base)))
    assert json.loads(build_user_content(QueryContext(**base, language="en")))["answer_language"] == "English"
