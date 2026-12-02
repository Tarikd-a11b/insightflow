import { afterEach, describe, expect, it, vi } from "vitest";
import { requestSql } from "./api";
import { DEMO_DATASETS } from "./demo";
import { loadGlossary, MAX_GLOSSARY, relevantGlossary, sanitizeGlossary, saveGlossary, termInText, validateEntry } from "./glossary";
import { outboundLog, totals } from "./outbound-log";

const entry = { term: "aktif müşteri", definition: "Son 90 günde sipariş veren müşteri." };

describe("validateEntry", () => {
  it("boşlukları ve kontrol karakterlerini temizler", () => {
    expect(validateEntry({ term: "  net\nciro ", definition: " iade  hariç ciro " }, [])).toEqual({
      ok: true,
      entry: { term: "net ciro", definition: "iade hariç ciro" },
    });
  });

  it("sunucunun reddedeceği girdileri önceden yakalar", () => {
    expect(validateEntry({ term: "x", definition: "tanım" }, []).ok).toBe(false);
    expect(validateEntry({ term: "terim", definition: "a".repeat(301) }, []).ok).toBe(false);
    expect(validateEntry({ term: "AKTİF MÜŞTERİ", definition: "başka tanım" }, [entry]).ok).toBe(false);
    const full = Array.from({ length: MAX_GLOSSARY }, (_, i) => ({ term: `terim ${i}`, definition: "tanım" }));
    expect(validateEntry({ term: "yeni terim", definition: "tanım" }, full).ok).toBe(false);
  });

  it("düzenlenen terim kendisiyle çakışmaz", () => {
    expect(validateEntry({ term: "aktif müşteri", definition: "Son 30 gün." }, [entry], "aktif müşteri").ok).toBe(true);
  });
});

describe("saklama", () => {
  function memoryStorage() {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
      get size() {
        return map.size;
      },
    };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("veri seti adına göre saklar ve geri okur", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    saveGlossary("Satışlar", [entry]);
    expect(loadGlossary("Satışlar")).toEqual([entry]);
    expect(loadGlossary("Başka veri")).toEqual([]);
    saveGlossary("Satışlar", []);
    expect(store.size).toBe(0);
  });

  it("bozuk kayıtları ayıklar", () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    store.setItem("insightflow.glossary.v1:x", "{bozuk");
    expect(loadGlossary("x")).toEqual([]);
    expect(sanitizeGlossary([entry, entry, { term: 1 }, null, { term: "ok terim", definition: "geçerli" }])).toEqual([
      entry,
      { term: "ok terim", definition: "geçerli" },
    ]);
  });

  it("depolama yoksa ya da atarsa boş döner, hata vermez", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("engelli");
      },
      setItem: () => {
        throw new Error("engelli");
      },
    });
    expect(loadGlossary("x")).toEqual([]);
    expect(() => saveGlossary("x", [entry])).not.toThrow();
  });
});

describe("modele giden gövde", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    outboundLog.clear();
  });

  it("sözlük varsa gövdeye eklenir, yoksa gövde değişmez", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ status: "unanswerable", reason: "x" }), { status: 200 });
      }),
    );
    const columns = [{ name: "sehir", type: "VARCHAR" }];
    await requestSql("Aktif müşteri?", { columns, glossary: [entry] });
    await requestSql("Toplam?", { columns, glossary: [] });
    expect(bodies[0].glossary).toEqual([entry]);
    expect(Object.keys(bodies[1])).toEqual(["question", "columns", "language"]);
    // Aynı terim iki soruda gitse de şeritte bir kez sayılır.
    await requestSql("Aktif müşteri yine?", { columns, glossary: [entry] });
    expect(totals(outboundLog.snapshot()).glossaryTerms).toBe(1);
  });
});

describe("demo önerileri", () => {
  it("her öneri geçerli ve sunucu sınırları içinde", () => {
    for (const demo of DEMO_DATASETS) {
      const list = demo.glossary ?? [];
      expect(sanitizeGlossary(list)).toEqual(list);
    }
  });
});

// Backend'deki test_term_matching_allows_turkish_suffixes ile aynı örnekler: iki taraf aynı kuralı uygulamalı.
describe("terim eşleşmesi", () => {
  it.each([
    ["büyük sipariş", "Büyük siparişlerin iade oranı nedir?", true],
    ["kampanya dönemi", "Kampanya döneminde kanal bazında ciro", true],
    ["net ciro", "Aylara göre toplam ciro nasıl değişti?", false],
    ["riskli müşteri", "30 günden fazla giriş yapmayan kaç müşteri var?", false],
    ["MRR", "Plan bazında mrr nedir?", true],
    ["net kâr", "Aylık NET KAR nasıl değişti?", true],
    ["İade", "iadeler", true],
  ])("%s ↔ %s → %s", (term, text, expected) => {
    expect(termInText(term, text)).toBe(expected);
  });

  it("yalnızca soruda veya takip zincirinde geçen terimler seçilir", () => {
    const glossary = [entry, { term: "net ciro", definition: "İadesiz ciro." }];
    expect(relevantGlossary(glossary, "Aylık toplam ciro?")).toEqual([]);
    expect(relevantGlossary(glossary, "Bunu şehre göre kır", [{ question: "Kaç aktif müşteri var?" }])).toEqual([entry]);
  });
});
