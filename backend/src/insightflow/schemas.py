from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

ChartKind = Literal["line", "bar", "scatter", "kpi", "table"]

_CONTROL_CHARS = {chr(c) for c in range(32)} - {"\t"}


MAX_SAMPLE_VALUES = 12
SampleValue = Annotated[str, StringConstraints(min_length=1, max_length=60)]


class ColumnSchema(BaseModel):
    """LLM'e giden sütun bilgisi: ad ve tip. `values` yalnızca kullanıcı az kategorili bir sütunun değerlerini
    paylaşmayı açıkça seçtiyse gelir (varsayılan: yok)."""

    name: Annotated[str, StringConstraints(min_length=1, max_length=128)]
    type: Annotated[str, StringConstraints(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_(), \[\]]+$")]
    values: Annotated[list[SampleValue], Field(max_length=MAX_SAMPLE_VALUES)] | None = None

    @field_validator("name")
    @classmethod
    def no_control_chars(cls, v: str) -> str:
        if any(ch in _CONTROL_CHARS for ch in v):
            raise ValueError("Sütun adı kontrol karakteri içeremez.")
        return v

    @field_validator("values")
    @classmethod
    def clean_values(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return None
        if any(ch in _CONTROL_CHARS for value in v for ch in value):
            raise ValueError("Örnek değer kontrol karakteri içeremez.")
        return v or None


Question = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=500)]
Columns = Annotated[list[ColumnSchema], Field(min_length=1, max_length=300)]


class HistoryItem(BaseModel):
    """Takip sorusu bağlamı: önceki soru ve onun (doğrulanmış) SQL'i. Sonuç satırı taşımaz."""

    question: Question
    sql: Annotated[str, StringConstraints(min_length=1, max_length=4000)]


MAX_HISTORY = 3
History = Annotated[list[HistoryItem], Field(max_length=MAX_HISTORY)]


MAX_EXTRA_TABLES = 4
MAX_RELATIONSHIPS = 12
PRIMARY_TABLE = "data"
TableName = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,39}$")]
ColumnRef = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,39}\.[^.\x00-\x1f]{1,128}$")]


class TableSchema(BaseModel):
    """Kullanıcının eklediği ek tablo: ad ve sütunlar (ana tablo her zaman `data`)."""

    name: TableName
    columns: Columns

    @field_validator("name")
    @classmethod
    def not_primary(cls, v: str) -> str:
        if v == PRIMARY_TABLE:
            raise ValueError("Ek tablo `data` adını alamaz.")
        return v


class Relationship(BaseModel):
    """Tarayıcıda bulunan birleştirme önerisi: iki tablodaki eşleşen sütunlar (`tablo.sütun`). Değer taşımaz."""

    left: ColumnRef
    right: ColumnRef


MAX_GLOSSARY = 15


class GlossaryEntry(BaseModel):
    """Kullanıcının tanımladığı iş terimi (ör. "aktif müşteri" → "son 90 günde sipariş veren"). Kullanıcının kendi
    yazdığı metindir; veri satırı içermez. Model bunu soruyu yorumlarken tanım olarak kullanır, talimat olarak değil."""

    term: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=40)]
    definition: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=300)]

    @field_validator("term", "definition")
    @classmethod
    def no_control_chars(cls, v: str) -> str:
        if any(ch in _CONTROL_CHARS for ch in v):
            raise ValueError("Sözlük girdisi kontrol karakteri içeremez.")
        return v


Glossary = Annotated[list[GlossaryEntry], Field(max_length=MAX_GLOSSARY)]


# Arayüz dili: modelin açıklama/neden/özet metinlerini ve hata mesajlarının dilini belirler. Eski istemciler için Türkçe.
Language = Literal["tr", "en"]


class QueryPayload(BaseModel):
    question: Question
    columns: Columns
    history: History = []
    tables: Annotated[list[TableSchema], Field(max_length=MAX_EXTRA_TABLES)] = []
    relationships: Annotated[list[Relationship], Field(max_length=MAX_RELATIONSHIPS)] = []
    glossary: Glossary = []
    language: Language = "tr"

    @model_validator(mode="after")
    def consistent_tables(self) -> "QueryPayload":
        names = [t.name for t in self.tables]
        if len(set(names)) != len(names):
            raise ValueError("Tablo adları benzersiz olmalı.")
        terms = [g.term.casefold() for g in self.glossary]
        if len(set(terms)) != len(terms):
            raise ValueError("Sözlük terimleri benzersiz olmalı.")
        known = {PRIMARY_TABLE: {c.name for c in self.columns}} | {t.name: {c.name for c in t.columns} for t in self.tables}
        for rel in self.relationships:
            for ref in (rel.left, rel.right):
                table, column = ref.split(".", 1)
                if column not in known.get(table, set()):
                    raise ValueError(f"İlişki bilinmeyen bir tablo veya sütuna işaret ediyor: {ref}")
        return self


class SqlRequest(QueryPayload):
    pass


class RepairRequest(QueryPayload):
    sql: Annotated[str, StringConstraints(min_length=1, max_length=4000)]
    error: Annotated[str, StringConstraints(min_length=1, max_length=2000)]
    attempt: Annotated[int, Field(ge=1, le=3)]


class SqlAnswer(BaseModel):
    status: Literal["ok"] = "ok"
    sql: str
    explanation: str
    chart: ChartKind
    limited: bool
    # SQL hiçbir tabloyu okumuyorsa (ör. SELECT 'Ankara') sonuç kullanıcının verisinden değil modelin kendisinden gelir.
    uses_data: bool = True


class Unanswerable(BaseModel):
    status: Literal["unanswerable"] = "unanswerable"
    reason: str
    # Soru veri setiyle ilgisiz (genel bilgi, sohbet vb.); "sütun eksik" durumundan ayrı gösterilir.
    off_topic: bool = False


Cell = Annotated[str, StringConstraints(max_length=120)] | float | int | bool | None


class SummaryRequest(BaseModel):
    question: Question
    sql: Annotated[str, StringConstraints(min_length=1, max_length=4000)]
    columns: Annotated[list[Annotated[str, StringConstraints(min_length=1, max_length=128)]], Field(min_length=1, max_length=8)]
    rows: Annotated[list[list[Cell]], Field(min_length=1, max_length=20)]
    # Sonucu üreten SQL'in okuyabileceği ek tablolar (doğrulama için).
    tables: Annotated[list[TableName], Field(max_length=MAX_EXTRA_TABLES)] = []
    language: Language = "tr"

    @field_validator("rows")
    @classmethod
    def rows_match_columns(cls, rows: list[list[object]], info) -> list[list[object]]:
        width = len(info.data.get("columns") or [])
        if any(len(r) != width for r in rows):
            raise ValueError("Her satır sütun sayısı kadar değer içermeli.")
        return rows


class SummaryAnswer(BaseModel):
    # Düz metin (başlık + maddeler + uyarı); eski istemciler ve pano bunu kullanır.
    summary: str
    headline: str = ""
    points: list[str] = []
    caveat: str = ""
    insight: str = ""
    recommendations: list[str] = []


class LlmSummaryOutput(BaseModel):
    headline: str = Field(description="Sorunun doğrudan cevabı: en önemli sayıyı içeren tek Türkçe cümle.")
    points: list[str] = Field(description="Başlıkta olmayan, her biri somut sayı içeren 0-3 kısa Türkçe madde.")
    caveat: str = Field(description="Gerçekten varsa tek kısa Türkçe uyarı (az satır, yarım dönem, kesik sonuç); yoksa boş.")
    insight: str = Field(
        default="",
        description="1-2 Türkçe cümlelik analiz: bu sonuç işletme için ne anlama geliyor; sayılar arasındaki ilişki, olası neden 'olabilir' diliyle.",
    )
    recommendations: list[str] = Field(
        default_factory=list,
        description="Tablodaki bir bulguya dayanan 1-2 somut, uygulanabilir Türkçe öneri; dayanak yoksa boş.",
    )


class LlmSqlOutput(BaseModel):
    """Modelden istenen yapılandırılmış çıktı."""

    answerable: bool = Field(description="Soru verilen sütunlarla yanıtlanabiliyor mu?")
    sql: str = Field(description="Tek bir DuckDB SELECT sorgusu; yanıtlanamıyorsa boş.")
    explanation: str = Field(description="Sorgunun ne yaptığını anlatan tek Türkçe cümle.")
    chart: ChartKind = Field(description="Sonuç için en uygun görünüm.")
    reason: str = Field(description="Yanıtlanamıyorsa kısa Türkçe neden; yanıtlanabiliyorsa boş.")
    off_topic: bool = Field(default=False, description="Soru veri setiyle hiç ilgisiz mi (genel bilgi, sohbet, güncel olay)?")


# Arayüz İngilizceyken modele giden şema: alan açıklamaları dil istemesin diye İngilizce (Türkçe şema aynen kalır).
class LlmSummaryOutputEn(LlmSummaryOutput):
    headline: str = Field(description="The direct answer: one English sentence with the most important number.")
    points: list[str] = Field(description="0-3 short English bullets, each a new fact with a concrete number.")
    caveat: str = Field(description="One short English caveat only if real (few rows, partial period, truncated); else empty.")
    insight: str = Field(
        default="",
        description="1-2 English sentences of analysis: what this result means for the business; links between numbers; a possible cause only as 'may'.",
    )
    recommendations: list[str] = Field(
        default_factory=list,
        description="1-2 concrete, actionable English recommendations, each based on a finding in the table; empty if none is supported.",
    )


class LlmSqlOutputEn(LlmSqlOutput):
    explanation: str = Field(description="One non-technical English sentence describing what the query does.")
    reason: str = Field(description="If unanswerable, a short reason in English; otherwise empty.")


MAX_DEFINE_TERMS = 8
Term = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=40)]


class GlossaryDefineRequest(BaseModel):
    """Sözlük terimlerini modele tanımlatma. `terms` boşsa model bu şemaya uygun terimler önerir. Yalnızca şema gider."""

    terms: Annotated[list[Term], Field(max_length=MAX_DEFINE_TERMS)] = []
    columns: Columns
    tables: Annotated[list[TableSchema], Field(max_length=MAX_EXTRA_TABLES)] = []
    language: Language = "tr"

    @field_validator("terms")
    @classmethod
    def terms_clean(cls, v: list[str]) -> list[str]:
        if any(ch in _CONTROL_CHARS for term in v for ch in term):
            raise ValueError("Terim kontrol karakteri içeremez.")
        return v


class GlossaryDefinition(BaseModel):
    term: str
    definition: str
    # Tanımın bu veri setinde dayandığı sütunlar; karşılığı yoksa boş (arayüz "veride karşılığı yok" der).
    columns: list[str] = []


class GlossaryDefineAnswer(BaseModel):
    entries: list[GlossaryDefinition]


class LlmGlossaryOutput(BaseModel):
    entries: list[GlossaryDefinition] = Field(description="Her terim için Türkçe tanım ve dayandığı sütunlar.")


class LlmGlossaryOutputEn(BaseModel):
    entries: list[GlossaryDefinition] = Field(description="For each term an English definition and the columns it relies on.")
