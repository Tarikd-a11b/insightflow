import {
  ArrowRight,
  BookOpen,
  Bot,
  Compass,
  Eye,
  FileWarning,
  GitMerge,
  HeartPulse,
  LayoutDashboard,
  Lock,
  MessageSquareText,
  Calculator,
  ShieldCheck,
  Sigma,
  TrendingDown,
  Users,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { DEMO_DATASETS, DEMO_TOTAL_ROWS } from "@/lib/demo";
import { formatInt } from "@/lib/format";
import { HowItWorks } from "./how-it-works";
import { LandingHeader } from "./landing-header";

/*
 * Tanıtım sayfası. Sayfadaki her sayı ölçümden gelir:
 *  - doğruluk: docs/eval/*.json (30.11.2026, 36 soru, referans SQL ile otomatik karşılaştırma)
 *  - performans: docs/benchmark (i7-1165G7, 16 GB)
 *  - güvenlik: backend/tests/test_validator.py (47 saldırı + 18 gerçekçi sorgu)
 * Bir sonuç değişirse README ile birlikte burası da güncellenmeli.
 */

const EVAL = [
  { label: "Yalnızca şema", total: 27, glossary: 1 },
  { label: "+ onaylı örnek değerler", total: 27, glossary: 1 },
  { label: "+ örnek değerler + sözlük", total: 34, glossary: 8, highlight: true },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground selection:bg-outbound/20">
      <LandingHeader />
      <main>
        <Hero />
        <Problem />
        <Approach />
        <Questions />
        <Section id="nasil" eyebrow="Nasıl çalışır" title="Bir sorunun altı adımı" lead="Her adımda bilginin nerede olduğu belli: yeşil cihazında kalanı, çivit modele gideni gösteriyor.">
          <HowItWorks />
        </Section>
        <Results />
        <Features />
        <Limits />
        <Closing />
      </main>
    </div>
  );
}

/* ---------- Ortak ---------- */

function Section({
  id,
  eyebrow,
  title,
  lead,
  tone = "plain",
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  lead?: ReactNode;
  tone?: "plain" | "panel";
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-baslik`} className={`scroll-mt-14 ${tone === "panel" ? "border-y border-border/60 bg-panel/60" : ""}`}>
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 sm:py-20">
        <div className="flex max-w-3xl flex-col gap-3">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-outbound">{eyebrow}</p>
          <h2 id={`${id}-baslik`} className="font-heading text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            {title}
          </h2>
          {lead && <p className="text-base leading-relaxed text-muted-foreground">{lead}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-2xl border border-border/70 bg-card/80 p-5 shadow-sm backdrop-blur-sm ${className}`}>{children}</div>;
}

/* ---------- Karşılama ---------- */

function Hero() {
  return (
    <section id="ust" className="relative overflow-hidden">
      <div className="ambient-glow ambient-glow-indigo -top-24 left-1/3 size-96 opacity-25 sm:size-[36rem]" aria-hidden />
      <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pt-14 pb-12 sm:px-6 sm:pt-20 lg:grid-cols-[1.05fr_1fr] lg:items-center">
        <div className="flex min-w-0 flex-col gap-5">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-outbound">MIS443 · Applied AI in Business</p>
          <h1 className="font-heading text-4xl leading-[1.08] font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            Verine Türkçe sor.
            <br />
            <span className="text-local">Verin cihazında kalsın.</span>
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
            InsightFlow, işletme verisi için <b className="text-foreground">gizliliği koruyan, doğal dille çalışan</b> bir analiz asistanı. Sorgu motoru
            tarayıcında çalışır. Yapay zekâ veriyi görmez, yalnızca tablonun şemasını görür ve <b className="text-foreground">sayıları hesaplamaz, SQL yazar</b>.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/uygulama"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-md transition-transform hover:scale-[1.03] active:scale-95"
            >
              Uygulamayı aç
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <a href="#nasil" className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-muted">
              Nasıl çalışır
            </a>
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">
            {DEMO_DATASETS.length} hazır veri seti · {formatInt(DEMO_TOTAL_ROWS)} satır · kurulum ve hesap gerekmez
          </p>
        </div>
        <BoundaryCard />
      </div>

      <div className="relative mx-auto grid max-w-6xl grid-cols-2 gap-3 px-4 pb-16 sm:px-6 lg:grid-cols-4">
        <Stat value="0 satır" label="veri modele gider" note="yalnızca sütun adı ve tipi" tone="local" />
        <Stat value="34 / 36" label="soruda doğru sonuç" note="referans SQL ile otomatik karşılaştırma" />
        <Stat value="47 / 47" label="saldırı sorgusu reddedildi" note="doğrulayıcı test seti" />
        <Stat value="252–510 ms" label="5 milyon satırda sorgu" note="tarayıcıda, dizüstü bilgisayarda" />
      </div>
    </section>
  );
}

function Stat({ value, label, note, tone }: { value: string; label: string; note: string; tone?: "local" }) {
  return (
    <Card className="flex min-w-0 flex-col gap-1">
      <span className={`font-heading text-2xl font-bold tracking-tight sm:text-3xl ${tone === "local" ? "text-local" : "text-foreground"}`}>{value}</span>
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="text-xs text-muted-foreground">{note}</span>
    </Card>
  );
}

/** Uygulamadaki gizlilik şeridinin büyütülmüş hâli: cihazda kalan ile modele giden, gerçek bir istek gövdesiyle. */
function BoundaryCard() {
  return (
    <figure aria-label="Cihaz sınırı örneği" className="flex min-w-0 flex-col overflow-hidden rounded-3xl border border-border/70 bg-card/80 shadow-xl backdrop-blur-md">
      <div className="flex items-center gap-2 border-b border-border/60 bg-local-soft/50 px-4 py-3">
        <Lock className="size-4 text-local" aria-hidden />
        <span className="text-sm font-semibold text-local">Cihazında</span>
        <span className="ml-auto font-mono text-xs text-local">26.403 satır<span className="hidden sm:inline"> · e-ticaret satışları</span></span>
      </div>
      <div className="grid grid-cols-4 gap-px bg-border/50 font-mono text-[10px] text-muted-foreground" aria-hidden>
        {["siparis_tarihi", "kategori", "toplam_tutar", "iade_edildi", "2024-01-01", "Giyim", "260,03", "true", "2024-01-01", "Ev & Yaşam", "1.044,51", "false", "…", "…", "…", "…"].map((c, i) => (
          <span key={i} className={`truncate bg-card px-2 py-1.5 ${i < 4 ? "font-semibold text-foreground/80" : ""}`}>
            {c}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2 border-y border-border/60 bg-outbound-soft/50 px-4 py-3">
        <Bot className="size-4 text-outbound" aria-hidden />
        <span className="text-sm font-semibold text-outbound">Modele giden</span>
        <span className="ml-auto font-mono text-xs text-outbound">satır yok</span>
      </div>
      <pre className="overflow-x-auto px-4 py-3 font-mono text-[11px] leading-relaxed text-foreground/85">{`{
  "question": "Kategori bazında net ciro nedir?",
  "columns": [
    { "name": "kategori", "type": "VARCHAR" },
    { "name": "toplam_tutar", "type": "DOUBLE" },
    { "name": "iade_edildi", "type": "BOOLEAN" }, …
  ],
  "glossary": [{ "term": "net ciro", "definition":
    "İade edilmeyen siparişlerin (iade_edildi = false)
     toplam_tutar toplamı." }]
}`}</pre>
      <figcaption className="border-t border-border/60 px-4 py-2 text-[11px] text-muted-foreground">
        Uygulamadaki &ldquo;Modele ne gitti?&rdquo; paneli her isteğin gövdesini bu şekilde birebir gösterir.
      </figcaption>
    </figure>
  );
}

/* ---------- Sorun ---------- */

function Problem() {
  const items = [
    {
      icon: Users,
      title: "Sorular kuyrukta bekliyor",
      body: "Yöneticinin “geçen ay hangi kategori düştü?” sorusu çoğu işletmede bir analistin ya da Excel bilen birinin sırasını bekliyor. Cevap geldiğinde soru çoktan değişmiş oluyor.",
    },
    {
      icon: FileWarning,
      title: "Veriyi sohbete yüklemek risk",
      body: "Hızlı yol, dosyayı bir yapay zekâ sohbetine yüklemek. Ama müşteri, sipariş ya da maaş satırları böylece şirketin dışına çıkar. Bu KVKK açısından ve ticari sır açısından kabul edilemez.",
    },
    {
      icon: Calculator,
      title: "Dil modeli sayıyı tahmin eder",
      body: "Dil modelleri hesap makinesi değildir. Bir tabloyu “okuyup” toplam verdiklerinde yanlış sayı akıcı ve kendinden emin bir cümleyle gelir. Yanlış olduğunu fark etmek zordur.",
    },
  ];
  return (
    <Section id="sorun" eyebrow="Sorun" title="Veriyle konuşmak ya yavaş ya da riskli" tone="panel">
      <div className="grid gap-4 md:grid-cols-3">
        {items.map((it) => (
          <Card key={it.title} className="flex flex-col gap-3">
            <span className="grid size-10 place-items-center rounded-xl border border-destructive/25 bg-destructive/10 text-destructive">
              <it.icon className="size-5" aria-hidden />
            </span>
            <h3 className="font-heading text-lg font-semibold">{it.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{it.body}</p>
          </Card>
        ))}
      </div>
    </Section>
  );
}

/* ---------- Yaklaşım ---------- */

function Approach() {
  const items = [
    {
      icon: Lock,
      tone: "local",
      title: "Veri cihazdan çıkmaz",
      body: "Dosya tarayıcıdaki DuckDB motorunda açılır. Modele yalnızca sütun adları ve tipleri gider. Fazlası (örnek değerler) yalnızca sen onaylarsan gider.",
    },
    {
      icon: Sigma,
      tone: "outbound",
      title: "Model hesap yapmaz",
      body: "Model soruyu SQL'e çevirir. Sayıları veritabanı hesaplar. Cevaptaki her sayının arkasında görünür bir sorgu vardır.",
    },
    {
      icon: ShieldCheck,
      tone: "plain",
      title: "Her adım denetlenir",
      body: "Model ne yazarsa yazsın, sorgu çalışmadan önce doğrulanır. Tarayıcıdaki motor da kilitlidir. İki katmanlı bir güvenlik var.",
    },
  ];
  return (
    <Section
      id="yaklasim"
      eyebrow="Yaklaşım"
      title="Yapay zekâya veriyi değil, soruyu ver"
      lead="InsightFlow işi ikiye böler. Dili anlamak modelin işi, hesaplamak ise veritabanının işi. Veri bu iki iş arasında hiç yer değiştirmez."
    >
      <div className="grid gap-4 md:grid-cols-3">
        {items.map((it) => (
          <Card key={it.title} className="flex flex-col gap-3">
            <span
              className={`grid size-10 place-items-center rounded-xl border ${
                it.tone === "local"
                  ? "border-local/30 bg-local-soft text-local"
                  : it.tone === "outbound"
                    ? "border-outbound/30 bg-outbound-soft text-outbound"
                    : "border-border bg-muted text-foreground"
              }`}
            >
              <it.icon className="size-5" aria-hidden />
            </span>
            <h3 className="font-heading text-lg font-semibold">{it.title}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{it.body}</p>
          </Card>
        ))}
      </div>
    </Section>
  );
}

/* ---------- Üç soru ---------- */

function Questions() {
  const qs = [
    {
      q: "Yalnızca şemayı gören bir model doğru SQL yazabilir mi?",
      a: "26 / 27",
      note: "genel soruda doğru sonuç. Satır görmeden yeterli.",
    },
    {
      q: "Şirkete özgü terimlerde (“riskli müşteri”, “net ciro”) ne oluyor?",
      a: "1 / 9 → 8 / 9",
      note: "sözlük olmadan model terimi kendisi tanımlıyor. Sözlükle tanımı uyguluyor.",
    },
    {
      q: "Hatalı sorguyu düzelten döngü doğruluğa katkı veriyor mu?",
      a: "0 / 144",
      note: "soruda devreye girdi. Güncel model ilk denemede çalışan SQL yazıyor, döngü bir güvenlik ağı olarak duruyor.",
    },
  ];
  return (
    <Section id="sorular" eyebrow="Ölçtüklerimiz" title="Üç soru, üç ölçüm" tone="panel" lead="Bu sorular ara raporda soruldu. Cevaplar 36 soruluk değerlendirmeden geliyor (Sonuçlar bölümü).">
      <div className="grid gap-4 md:grid-cols-3">
        {qs.map((it, i) => (
          <Card key={it.q} className="flex flex-col gap-3">
            <span className="font-mono text-[11px] font-semibold text-outbound">S{i + 1}</span>
            <p className="font-heading text-base font-semibold leading-snug">{it.q}</p>
            <p className="mt-auto font-heading text-3xl font-bold tracking-tight text-foreground">{it.a}</p>
            <p className="text-sm leading-relaxed text-muted-foreground">{it.note}</p>
          </Card>
        ))}
      </div>
    </Section>
  );
}

/* ---------- Sonuçlar ---------- */

function Bars({ caption, max, rows }: { caption: string; max: number; rows: { label: string; value: number; highlight?: boolean }[] }) {
  return (
    <figure className="flex flex-col gap-2.5">
      <figcaption className="text-xs font-semibold text-muted-foreground">{caption}</figcaption>
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[minmax(0,9.5rem)_1fr_auto] items-center gap-3 text-xs sm:grid-cols-[12rem_1fr_auto]">
          <span className={`truncate ${r.highlight ? "font-semibold text-foreground" : "text-muted-foreground"}`} title={r.label}>
            {r.label}
          </span>
          <span className="h-2.5 rounded-full bg-muted" aria-hidden>
            <span
              className={`block h-full rounded-full ${r.highlight ? "bg-outbound" : "bg-outbound/45"}`}
              style={{ width: `${(r.value / max) * 100}%` }}
            />
          </span>
          <span className={`font-mono tabular-nums ${r.highlight ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
            {r.value}/{max}
          </span>
        </div>
      ))}
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th>Yapılandırma</th>
            <th>Doğru</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td>{r.label}</td>
              <td>
                {r.value} / {max}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Results() {
  return (
    <Section
      id="sonuclar"
      eyebrow="Sonuçlar"
      title="İddia değil, ölçüm"
      lead="36 sorunun her biri için elle yazılmış bir referans SQL var. Modelin cevabı gerçek veride çalıştırılıp referansla otomatik karşılaştırıldı. Soruların 9'u şirkete özgü bir terime dayanıyor, 2'si veriyle yanıtlanamıyor."
    >
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="flex flex-col gap-6 lg:col-span-2">
          <div className="flex flex-col gap-1">
            <h3 className="font-heading text-lg font-semibold">Doğruluk: modele ne kadar bağlam verildiğine göre</h3>
            <p className="text-sm text-muted-foreground">Gemini, 30 Kasım 2026, yapılandırma başına tek koşu.</p>
          </div>
          <Bars caption="Tüm sorular (36)" max={36} rows={EVAL.map((e) => ({ label: e.label, value: e.total, highlight: e.highlight }))} />
          <Bars caption="Şirkete özgü terim içeren sorular (9)" max={9} rows={EVAL.map((e) => ({ label: e.label, value: e.glossary, highlight: e.highlight }))} />
          <p className="text-xs leading-relaxed text-muted-foreground">
            Genel sorularda üç yapılandırma da 26/27. Farkın tamamı terim sorularından geliyor. Sözlüğün ilk sürümü bütün terimleri her soruyla
            gönderiyordu ve model &ldquo;toplam ciro&rdquo; sorusuna &ldquo;net ciro&rdquo; tanımını uyguladı. Bu da ölçümle yakalandı; artık yalnızca soruda geçen
            terim gidiyor.
          </p>
        </Card>

        <Card className="flex flex-col gap-3">
          <span className="grid size-10 place-items-center rounded-xl border border-outbound/30 bg-outbound-soft text-outbound">
            <TrendingDown className="size-5" aria-hidden />
          </span>
          <h3 className="font-heading text-lg font-semibold">Sözlük olmadan yanlış ama &ldquo;çalışan&rdquo; cevap</h3>
          <p className="text-sm text-muted-foreground">&ldquo;Kaç riskli müşteri var?&rdquo;</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-border bg-muted/60 p-3">
              <p className="font-heading text-2xl font-bold text-muted-foreground line-through decoration-destructive/70">1.594</p>
              <p className="text-[11px] text-muted-foreground">sözlüksüz: model kendi tanımını kurdu</p>
            </div>
            <div className="rounded-xl border border-outbound/30 bg-outbound-soft/50 p-3">
              <p className="font-heading text-2xl font-bold text-foreground">31</p>
              <p className="text-[11px] text-muted-foreground">sözlükle: şirketin tanımı</p>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            İki sorgu da hatasız çalıştı. Asıl risk de bu: yanlış cevap hata vermiyor. Bu yüzden terimin tanımını kullanıcı veriyor.
          </p>
        </Card>

        <Card className="flex flex-col gap-3">
          <h3 className="font-heading text-lg font-semibold">Tarayıcıda hız</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">1 milyon satır</dt>
            <dd className="font-mono tabular-nums">59–137 ms / sorgu</dd>
            <dt className="text-muted-foreground">5 milyon satır</dt>
            <dd className="font-mono tabular-nums">252–510 ms / sorgu</dd>
            <dt className="text-muted-foreground">5 milyon satır</dt>
            <dd className="font-mono tabular-nums">11,9 sn yükleme + profil</dd>
          </dl>
          <p className="text-xs text-muted-foreground">5 analitik sorgunun medyan aralığı. Intel i7-1165G7, 16 GB RAM.</p>
        </Card>

        <Card className="flex flex-col gap-3">
          <h3 className="font-heading text-lg font-semibold">Güvenlik testleri</h3>
          <p className="font-heading text-3xl font-bold">47 / 47</p>
          <p className="text-sm text-muted-foreground">
            saldırı sorgusu reddedildi (dosya okuma, ortam değişkeni, çoklu ifade…). <b className="text-foreground">18 / 18</b> gerçekçi analitik sorgu kabul edilip gerçek veride çalıştı.
          </p>
        </Card>

        <Card className="flex flex-col gap-3">
          <h3 className="font-heading text-lg font-semibold">Otomatik testler</h3>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="font-mono font-semibold tabular-nums">155</dt>
            <dd className="text-muted-foreground">backend testi</dd>
            <dt className="font-mono font-semibold tabular-nums">137</dt>
            <dd className="text-muted-foreground">arayüz birim testi</dd>
            <dt className="font-mono font-semibold tabular-nums">25</dt>
            <dd className="text-muted-foreground">gerçek tarayıcıda uçtan uca senaryo</dd>
          </dl>
          <p className="text-xs text-muted-foreground">Her değişiklikte otomatik çalışıyor. Biri bile düşerse yayına alınmıyor.</p>
        </Card>
      </div>
    </Section>
  );
}

/* ---------- Özellikler ---------- */

function Features() {
  const items = [
    { icon: MessageSquareText, title: "Türkçe soru", body: "“Aylara göre ciro nasıl değişti?” Cevap grafik, tablo ve tek cümle olarak gelir." },
    { icon: GitMerge, title: "Birden çok tablo", body: "Siparişler ve müşteriler gibi dosyaları ekle. Eşleşen sütunlar bulunur, gerektiğinde JOIN kurulur." },
    { icon: ArrowRight, title: "Takip soruları", body: "“Bunu şehre göre kır”, “sadece 2025”. Önceki sorgu temel alınır." },
    { icon: TrendingDown, title: "Neden değişti?", body: "İki dönem arasındaki farkı kategorilere böler. Model kullanmaz, toplamları doğrular." },
    { icon: HeartPulse, title: "Veri sağlığı", body: "Tekrarlar, yazım farkları, “N/A” gibi değerler bulunur. Tek tıkla düzeltilir, orijinal korunur." },
    { icon: Compass, title: "Otomatik keşif", body: "Kural tabanlı ilk içgörüler. Model çağrısı yok, veri seti açılır açılmaz hazır." },
    { icon: BookOpen, title: "İş terimleri sözlüğü", body: "Şirketine özgü terimleri tanımla. Yalnızca soruda geçen terimin tanımı gider." },
    { icon: LayoutDashboard, title: "Pano ve PDF", body: "Cevapları panoya sabitle, rapor olarak indir. Pano tarayıcında saklanır." },
    { icon: Eye, title: "Modele ne gitti?", body: "Sunucuya giden her isteğin gövdesi birebir. Gizlilik iddiası kanıtıyla birlikte." },
  ];
  return (
    <Section id="ozellikler" eyebrow="Neler yapılır" title="Analistin günlük işleri, tarayıcıda" tone="panel">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((it) => (
          <li key={it.title}>
            <Card className="flex h-full gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border bg-muted text-foreground">
                <it.icon className="size-4" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <span className="font-heading text-sm font-semibold">{it.title}</span>
                <span className="text-sm leading-relaxed text-muted-foreground">{it.body}</span>
              </span>
            </Card>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ---------- Sınırlar ---------- */

function Limits() {
  const items = [
    "Ölçüm tek bir model ailesiyle (Gemini), tek günde ve yapılandırma başına tek koşuyla yapıldı. Model cevapları koşudan koşuya değişebiliyor.",
    "Sorular sentetik demo verisi üzerinde ve tek anlamlı yazıldı. Belirsiz soruların nasıl yorumlandığı ölçülmedi.",
    "Kalan iki hata gerçek model hatası: biri gereksiz bir JOIN ile sipariş vermemiş müşterileri sayım dışı bırakıyor, diğeri bir koşulu yanlış düzeyde uyguluyor. SQL görünür olduğu için ikisi de denetlenebilir.",
    "Düzeltme döngüsünün katkısı daha zayıf bir modelle ölçülmek istendi. Ölçüm günü erişilebilir zayıf model yoktu.",
    "Yanıt motoru ücretsiz sunucuda çalışıyor. Uzun süre kullanılmadıysa ilk soruda 20–50 saniye uyanma gecikmesi olabilir.",
  ];
  return (
    <Section id="sinirlar" eyebrow="Sınırlar" title="Bilinmesi gerekenler" lead="Bir analiz aracına güvenmek için nerede yanılabileceğini de bilmek gerekir.">
      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((t) => (
          <li key={t} className="flex gap-3 rounded-2xl border border-border/70 bg-card/60 p-4 text-sm leading-relaxed text-foreground/85">
            <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
    </Section>
  );
}

/* ---------- Kapanış ---------- */

function Closing() {
  return (
    <section aria-labelledby="kapanis-baslik" className="border-t border-border/60 bg-panel/60">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-4 py-16 text-center sm:px-6">
        <h2 id="kapanis-baslik" className="font-heading text-3xl font-bold tracking-tight text-balance sm:text-4xl">
          Kendi verinle ya da hazır bir veri setiyle dene
        </h2>
        <p className="max-w-xl text-muted-foreground">Kayıt yok, kurulum yok. Dosyan cihazından çıkmaz.</p>
        <Link
          href="/uygulama"
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-md transition-transform hover:scale-[1.03] active:scale-95"
        >
          Uygulamayı aç
          <ArrowRight className="size-4" aria-hidden />
        </Link>
        <dl className="mt-6 grid w-full max-w-3xl gap-4 border-t border-border/60 pt-6 text-left text-sm sm:grid-cols-3">
          <div>
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Proje</dt>
            <dd className="mt-1">MIS443 Applied AI in Business</dd>
          </div>
          <div>
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Hazırlayan</dt>
            <dd className="mt-1">Bilal Tarık Demir · İzmir Bakırçay Üniversitesi, Yönetim Bilişim Sistemleri</dd>
          </div>
          <div>
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Kaynak kod</dt>
            <dd className="mt-1">
              <a href="https://github.com/Tarikd-a11b/insightflow" className="underline underline-offset-2 hover:text-local">
                github.com/Tarikd-a11b/insightflow
              </a>
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
