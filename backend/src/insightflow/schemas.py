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


class Unanswerable(BaseModel):
    status: Literal["unanswerable"] = "unanswerable"
    reason: str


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
    summary: str


class LlmSummaryOutput(BaseModel):
    summary: str = Field(description="En fazla iki cümlelik Türkçe yönetici özeti.")


class LlmSqlOutput(BaseModel):
    """Modelden istenen yapılandırılmış çıktı."""

    answerable: bool = Field(description="Soru verilen sütunlarla yanıtlanabiliyor mu?")
    sql: str = Field(description="Tek bir DuckDB SELECT sorgusu; yanıtlanamıyorsa boş.")
    explanation: str = Field(description="Sorgunun ne yaptığını anlatan tek Türkçe cümle.")
    chart: ChartKind = Field(description="Sonuç için en uygun görünüm.")
    reason: str = Field(description="Yanıtlanamıyorsa kısa Türkçe neden; yanıtlanabiliyorsa boş.")


# Arayüz İngilizceyken modele giden şema: alan açıklamaları dil istemesin diye İngilizce (Türkçe şema aynen kalır).
class LlmSummaryOutputEn(LlmSummaryOutput):
    summary: str = Field(description="An executive summary in English, at most two sentences.")


class LlmSqlOutputEn(LlmSqlOutput):
    explanation: str = Field(description="One non-technical English sentence describing what the query does.")
    reason: str = Field(description="If unanswerable, a short reason in English; otherwise empty.")
