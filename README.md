# InsightFlow

Verini tarayıcına bırak, doğal dille sor. Dosya cihazdan çıkmaz: sorgu motoru (DuckDB-WASM) tarayıcıda çalışır, yapay zekâya yalnızca tablonun şeması gider.

**Canlı:** https://insightflow-rust.vercel.app · API: https://insightflow-api-d2gf.onrender.com/docs

> API, Render'ın ücretsiz planında çalışıyor ve 15 dakika boşta kalınca uyuyor. İlk açılışta 20–50 sn uyanma gecikmesi olabilir. Bu sırada arayüz "Yanıt motoru uyanıyor…" gösterir ve sunucu hazır olunca soru kutusu kendiliğinden açılır. Veri yükleme ve profil çıkarma backend'e bağlı olmadığı için hemen çalışır.

Plan ve mimari: [`docs/InsightFlow_Proje_Plani_v2.pdf`](docs/InsightFlow_Proje_Plani_v2.pdf) · Performans: [`docs/benchmark`](docs/benchmark/README.md)

## Durum

| Faz | İçerik | Durum |
| --- | --- | --- |
| 1 | Tarayıcıda veri çekirdeği: CSV/Parquet/Excel yükleme, motor kilidi, profil, örnek sorular, demo veri setleri | ✅ |
| 2 | Güvenli text-to-SQL: şema-only prompt, sqlglot doğrulama + saldırı test seti, self-healing, istek sınırı, soru-cevap akışı | ✅ |
| 3 | Grafik seçici (ECharts: çizgi/çubuk/dağılım/KPI) + onaylı yönetici özeti | ✅ |
| 4 | "Modele ne gitti?" paneli, grafik panosu (IndexedDB), durdurma, backend durumu, boş/hata durumları | ✅ |
| 5 | Playwright E2E, benchmark, CSP, Docker, CI, canlıya alma (Render + Vercel) | ✅ |

## Akış

```
Tarayıcı                                   Backend (durumsuz)                Gemini
────────                                   ──────────────────                ──────
dosya → DuckDB-WASM (kilitli)
şema {ad, tip}  + soru  ───────────────▶  POST /sql ──────────────────────▶  yapılandırılmış JSON
                                          sqlglot doğrulama ◀─────────────  {sql, açıklama, grafik}
                                          (red → nedenini modele geri besle, en fazla 3 tur)
onaylı SQL  ◀───────────────────────────
sorgu tarayıcıda koşar
  hata → değerleri maskele → POST /repair (en fazla 3 kez)
sonuç tablosu (satırlar asla sunucuya gitmez)
```

## Performans (özet)

Ayrıntılar ve yöntem: [`docs/benchmark/README.md`](docs/benchmark/README.md). i7-1165G7, 16 GB RAM.

| | 100 bin satır | 1 milyon satır | 5 milyon satır |
| --- | ---: | ---: | ---: |
| Tarayıcıda 5 analitik sorgu (medyan aralığı) | 9–37 ms | 59–137 ms | 252–510 ms |
| Tarayıcıda yükleme + profil | 0,8 sn | 3,0 sn | 11,9 sn |
| Yerel Python: DuckDB / pandas sorgu hızı | 1,4× | 4,1× | 4,5× |
| Yerel Python: tepe bellek, DuckDB'de pandas'a göre | −%48 | −%37 | −%29 |

## Güvenlik

**Tarayıcıda**
- Dosya `data` tablosuna alındıktan sonra `enable_external_access=false` ve `lock_configuration=true` uygulanır. Motor, kilidi doğrulamadan veri setini açmaz. E2E testi: doğrulayıcı atlatılsa bile `read_text(...)` motor tarafından reddedilir.
- **Aynı alan adından API + CSP** (`next.config.ts`): tarayıcı API'ye doğrudan değil, uygulamanın kendi `/api/*` yolundan gider; Next bu isteği sunucu tarafında Render'a iletir. Böylece CSP `connect-src 'self'` olabiliyor: bir hata ya da kötü niyetli bir bağımlılık olsa bile tarayıcı uygulamanın kendi sunucusu dışında hiçbir yere istek atamaz. İlk sürümde tarayıcı `*.onrender.com`'a doğrudan gidiyordu ve reklam engelleyiciler bunu üçüncü taraf istek sayıp engelledi (`net::ERR_BLOCKED_BY_CLIENT`); vekil bu sorunu da çözdü.
- DuckDB-WASM'ın parquet/json eklentileri derleme sırasında indirilip kendi alan adından sunulur. Varsayılan davranışta çalışma anında `extensions.duckdb.org`'a istek atılıyordu. Bu, CSP eklenince fark edildi ve E2E testiyle kilitlendi: sayfa dış hiçbir adrese istek atmaz.
- Onarım isteğine giden DuckDB hata mesajında tırnak içi değerler ve sayılar maskelenir (`src/lib/sanitize.ts`).
- **Onaylı örnek değerler** (`src/lib/data/sample-values.ts`, varsayılan kapalı): kullanıcı isterse az kategorili metin sütunlarının değerleri (en fazla 12 değer, kimlik sütunları hariç, ör. `islem_turu: Gelir, Gider`) modele gönderilir.
  - Gönderilecek değerlerin tamamı önce gösterilir; sütun sütun seçilir.
  - Şerit ve "Modele ne gitti?" paneli paylaşılan değerleri sayar.
  - Backend değer sayısını ve uzunluğunu sınırlar.

**Backend** (`src/insightflow/validator.py`)
- Tek ifade; kök yalnızca SELECT veya UNION/INTERSECT/EXCEPT.
- Tablo izin listesi: yalnızca `data` ve sorgunun kendi CTE'leri. Şema niteliği, dosya yolu ve tablo fonksiyonu yasak.
- Fonksiyon izin listesi: `read_csv`, `glob`, `getenv`, `current_setting`, `duckdb_*` gibi fonksiyonlar SELECT içinde olsa bile reddedilir.
- LIMIT yoksa eklenir, 1000'den büyükse düşürülür.
- Ek korumalar:
  - Hata mesajları sunucuda da ayrıca temizlenir.
  - IP başına istek sınırı var.
  - Girdi boyutu ve sütun adları doğrulanır.
- `tests/test_validator.py`: 47 saldırı sorgusu (hepsi reddedilmeli) ve 18 gerçekçi analitik sorgu (hepsi kabul edilip gerçek DuckDB'de demo verisi üzerinde çalışmalı).

## Grafikler ve yönetici özeti

- `src/lib/chart-spec.ts`: modelin grafik önerisi yalnızca bir ipucu. Sonucun şekli (tarih/sayı/kategori sütunları) uymuyorsa şekle uygun tür seçilir.
  - Uzun biçimli zaman serileri (ay, kategori, değer) seriye çevrilir. En fazla 4 seri çizilir, fazlası "Diğer"e toplanır.
  - Farklı büyüklükteki ölçüler tek eksende çizilmez.
- Palet: dataviz referans paletinin ilk 4 slotu, uygulamanın açık ve koyu kart yüzeylerinde `validate_palette.js` ile doğrulandı. Yeşil ve çivit arayüzde "cihazda kalan / modele giden" anlamına ayrıldığı için grafiklerde kullanılmaz. Her grafikte tablo görünümü var.
- **Yönetici özeti**, veri sözleşmesinin tek istisnası:
  - Kullanıcı onayı ve gidecek tablonun önizlemesi olmadan istek atılmaz.
  - En fazla 20 satır × 8 sütun gönderilir.
  - Sunucu, sonucu üreten SQL'in toplulaştırılmış olduğunu yeniden doğrular (`summary.py`). `data`'yı okuyan her SELECT GROUP BY veya toplama fonksiyonu içermeli; pencere fonksiyonu ve alt sorgudaki COUNT sayılmaz.

## Birden fazla dosya ve birleştirme (JOIN)

- İlk dosya `data` tablosu olur; birlikte seçilen ya da sonradan **Dosya ekle** ile eklenen dosyalar adlarından türetilen tablolar olur (`Müşteri Listesi.xlsx` → `musteri_listesi`, `src/lib/data/tables.ts`). En fazla 4 ek tablo var.
- **İlişkiler tarayıcıda bulunur:** aynı adlı, uyumlu tipli anahtar sütunlar için DuckDB'de eşleşme oranı hesaplanır (ör. `data.musteri_id ↔ musteriler.musteri_id · %87 eşleşme`). Modele yalnızca `tablo.sütun` çiftleri gider; oran ve değer gitmez.
- **Kilit korunur:** motor dış erişime kilitli olduğu için dosya eklemek/çıkarmak yeni bir DuckDB örneğini tüm dosyalarla yeniden kurar. Eklenen dosya okunamazsa önceki veri seti çalışmaya devam eder.
- **Backend:** istek şeması `tables` ve `relationships` alır. Tablo adları `^[a-z][a-z0-9_]{0,39}$`, `data` olamaz, benzersizdir; ilişkiler yalnızca bilinen tablo ve sütunlara işaret edebilir.
  - Doğrulayıcının tablo izin listesi yalnızca bildirilen tablolara genişler.
  - Yönetici özetinin toplulaştırma kuralı her gerçek tabloya uygulanır: JOIN veya UNION ile ham satır sızdırılamaz.
- **Arayüz:** tablolar ve ilişkiler paneli, tabloya göre şema ve önizleme, birleştirme gerektiren öneri soruları, iki tablolu demo (**Siparişler + müşteriler**).
- **Değerlendirme** (`scripts/eval_join.py`): gerçek modelle 5 sorunun 5'i doğru tablo kullanımıyla ilk denemede çalıştı. Buna `LEFT JOIN … IS NULL` ile "müşteri kaydı olmayan siparişler" de dahil. Tek tabloyla yanıtlanabilen soruda gereksiz JOIN yapılmadı.

## Veriyi keşfet

- **Veriyi keşfet** butonu (`src/lib/explore.ts`), soru sormadan hazır içgörüler üretir; **model çağrısı yapmaz**, sorgular tarayıcıda koşar, cümleler sonuçlardan kural tabanlı ve basit istatistikle kurulur.
- Aylık trend: en yüksek ay, ortalamadan 2 standart sapma aşağıdaki olağan dışı ay, son 3 ay değişimi.
- En büyük kategorinin payı ve ilk 3 kategorinin toplam payı.
- Evet/hayır sütununda gruplar arası oran farkı (ör. iade oranı en yüksek Giyim %13,7, genel %7,3).
- İki ölçü arasındaki korelasyon (tüm veri üzerinden `corr`, grafik için tekrarlanabilir örneklem).
- Veri kalitesi: birebir tekrar eden kayıtlar ve %5'ten fazla boş değer içeren sütunlar.
- İçgörü kartları panoya sabitlenebilir, PDF'e girer; **Buna devam et** ile içgörünün SQL'i takip sorusunun bağlamı olur. Keşif sonrası soru kutusu kendiliğinden bir içgörüye bağlanmaz.
- Üç demo veri setinde yaklaşık 1 sn.

## Cevap cümlesi

- Model, sonucu görmeden SQL ve "sorgu ne yapıyor" açıklaması yazar; bu açıklama soruyu cevaplamaz. Bu yüzden her yanıtın üstünde sonuçtan tarayıcıda kurulan bir **cevap cümlesi** gösterilir (`src/lib/answer-text.ts`). Model çağrısı yoktur, cümle yalnızca sonuç tablosundaki sayılardan kurulur; neden ya da tavsiye içermez.
- Sonucun şekline göre: tek satırda değerler; sıralamada en yüksek/en düşük, toplanabilir değerlerde toplamın payı ve ilk 3'ün payı; zaman serisinde ilk→son değişim ve zirve; iki sayısal sütunda ilişki.
- Ortalama ve oran gibi değerlerde "toplamın payı" verilmez; sonuç 1.000 satır sınırında kesildiyse de verilmez (eksik toplam yanıltır).
- Model açıklaması "Nasıl hesaplandı" olarak altta kalır. Cümle panoya ve PDF rapora da girer.

## Neden değişti?

- Zaman serisi yanıtlarında **Neden Değişti?** butonu (`src/lib/why.ts`), seçilen iki dönem arasındaki farkı kategorilere böler (katkı analizi). **Model çağrısı yapmaz**, her şey tarayıcıdaki kilitli motorda koşar.
- Yanıtın SQL'i DuckDB'nin kendi ayrıştırıcısıyla (`json_serialize_sql`) ağaca çevrilir. Aynı sorgu, aynı FROM/JOIN ve WHERE ile, bu kez her kategorik sütuna göre de gruplanarak yeniden kurulur (`json_deserialize_sql`). Regex ile SQL kurcalanmaz.
- Yalnızca toplanabilir ölçülerde çalışır (`SUM`, `COUNT`, `ROUND(SUM(...))`). Ortalama, oran ya da benzersiz sayımın değişimi kategorilere paylaştırılamayacağı için analiz yapılmaz ve nedeni yazılır. CTE, alt sorgu, UNION, HAVING ve DISTINCT de aynı şekilde gerekçeyle reddedilir.
- Her kırılımın toplamı orijinal sonuçla karşılaştırılır; tutmazsa yanlış bir hikâye anlatmak yerine analiz gösterilmez.
- **Yarım son dönem:** zaman ifadesi `date_trunc('month' | 'quarter' | 'year', sütun)` ise, aynı FROM/WHERE ile verideki son tarih okunur. Karşılaştırılan son dönem tamamlanmamışsa (ör. veri 10 Aralık'ta bitiyor) analizin üstünde uyarı çıkar. Düşüşün bir kısmı eksik günlerden kaynaklanıyor olabilir.
- Çıktı: değişimin en büyük kaynağı, ikinci etken, ters yönde hareket eden değer ve her kırılım için artış/düşüş çubukları. Değişim tek bir değerde yoğunlaşmıyorsa bunu söyler.
- Örnek (e-ticaret demosu, iadeler hariç ciro): Kasım → Aralık 2025'te 2,8 Mn → 2 Mn (−%29,2). Düşüşün %66 kadarı "Yeni" müşteri segmentinden. Değerler Python DuckDB ile ayrıca hesaplanarak doğrulandı.

## Veri Sağlığı

- **Veri Sağlığı** sekmesi (`src/lib/data/health.ts`) yüklenen tabloyu tarar ve yaygın kalite sorunlarını listeler. **Model çağrısı yapmaz**; tarama ve düzeltmeler tarayıcıdaki motorda koşar. Sekme rozeti açık sorun sayısını gösterir.
- Tek tıkla düzeltilenler: tekrar eden satırlar, aynı değerin farklı yazımları ("İzmir" / "izmir " / "IZMIR"; büyük/küçük harf, boşluk ve Türkçe ı/i farkı yok sayılır, en sık temiz yazım hedef olur), boş yerine yazılmış değerler ("N/A", "-") ve metin olarak saklanmış sayı/tarih (1.234,5 biçimi ve gün.ay.yıl dahil). Çevrilemeyen değerler önceden örnekleriyle gösterilir.
- Yalnızca bilgi verilenler: eksik değerler (tahminle doldurmak veri uydurmak olur) ve aykırı değerler (hata da olabilir gerçek de). Aykırılık çeyrekler arası açıklığın 3 katı ile ölçülür; tümü pozitif sütunlarda (fiyat, tutar) logaritmik ölçekte, yoksa demo verisinde bile binlerce sıradan pahalı ürün "aykırı" görünüyordu.
- Kod/kimlik sütunları (`_id`, `kod`, telefon…) ve başında sıfır olan değerler sayıya çevrilmez.
- **Orijinal veri değişmez**: ilk düzeltmede tablo `__orijinal_<ad>` olarak saklanır, temiz görünüm her seferinde ondan yeniden kurulur. Her düzeltme tek tek geri alınabilir, **Orijinale dön** hepsini kaldırır. Saklanan tablo modele giden şemada yer almaz.
- Düzeltmeden sonra profil, önizleme, ilişkiler ve modele giden şema güncellenir (örn. `tutar` metinden sayıya geçer); önceki yanıtlar değişmez. Dosya eklenip motor yeniden kurulduğunda düzeltmeler yeniden uygulanır.
- Taramanın SQL'i birim testlerde uygulamanın kullandığı DuckDB-WASM sürümüyle (Node'da) gerçekten çalıştırılır.

## İş terimleri sözlüğü

Model "riskli müşteri" ya da "büyük sipariş" gibi terimleri genel bir varsayımla yorumlar. Ama bu terimlerin anlamı şirketten şirkete değişir. Kullanıcı terimi sözlükte tanımlar ("riskli müşteri" → "churn olmamış, 30 günden fazla giriş yapmamış, NPS ≤ 6"). Bir terimin tanımı yalnızca o terim soruda (ya da takip zincirindeki önceki sorularda) geçtiğinde, şemanın yanında `glossary` alanıyla gider. Eşleşme Türkçe ekleri tolere eder ("büyük sipariş" ↔ "büyük siparişlerin"). Ön yüz (`relevantGlossary`) ve backend (`relevant_glossary`) aynı kuralı uygular. Model soruda geçen terimin tanımını birebir uygular ve hangi tanımı kullandığını açıklama cümlesinde söyler.

- Gidenler kullanıcının kendi yazdığı metinlerdir, veri satırı gitmez. Şerit ("+ 2 tanım"), soru çubuğu ve "Modele ne gitti?" paneli tanımların gittiğini gösterir.
- Sözlük bu tarayıcıda, veri seti adına göre saklanır (`src/lib/glossary.ts`). Sunucuda tutulmaz. En fazla 15 terim olabilir (terim 2–40, tanım 3–300 karakter). İstemci ve sunucu aynı sınırları uygular.
- Demo setlerinde gerçek sütunlara dayanan örnek terimler tek tıkla eklenebilir.
- Gerçek modelle ilk kontrol (30.11.2026, Gemini, tek koşu): "Kaç riskli müşteri var?" sorusu sözlük olmadan 1.594 müşteri döndü. Model "30 günden uzun giriş yok **veya** 5'ten fazla destek talebi" diye kendi tanımını kurmuştu. Sözlükle sonuç 31 müşteri oldu. "Büyük siparişlerin iade oranı" sözlük olmadan "ortalamanın üstü" eşiğiyle %5,79 çıktı, sözlükle (≥ 5.000 TL) %4,58 çıktı. "Net ciro" iki durumda da aynı çıktı, çünkü modelin tahmini tanımla örtüşüyordu.

## Takip soruları

- Son yanıt varsayılan olarak bağlamdır; soru kutusunun üstündeki "Önceki soruyla bağlantılı" etiketi × ile kaldırılabilir, herhangi bir karttaki **Buna devam et** bağlamı o karta çevirir.
- Modele bağlam olarak yalnızca önceki soru ve SQL'i gider, en fazla 3 adım geriye (`src/lib/followup.ts`); sonuç satırı gitmez.
- Prompt "X bazında kır" (gruplamayı koruyup ekler), "aynısını X için yap" (gruplamayı değiştirir) ve "sadece …" (filtre ekler) ifadelerini ayırır.
- `scripts/eval_followup.py`: gerçek modelle 3 takip zincirinin 3'ü beklenen değişikliği uyguladı. İlk koşuda "kanal bazında kır" ayları düşürüyordu; prompt bu ayrımla düzeltildi.

## Şeffaflık ve pano

- **Modele ne gitti?** (`src/lib/outbound-log.ts`): sunucuya giden her istek tek bir `postJson` üzerinden geçer ve gövdesi gönderildiği hâliyle kayda alınır. Üst şeritteki sayılar bu kayıttan türetilir; şeride tıklayınca gövdelerin kendisi açılır.
- **Pano** (`src/lib/pins.ts`): sabitlenen yanıt, sonuç satırlarıyla (ve varsa yönetici özetiyle) birlikte yalnızca tarayıcının IndexedDB'sinde saklanır.
- **PDF rapor** (`src/lib/report.ts`): panodaki tüm analizler ya da tek bir yanıt, tarayıcıda PDF'e dönüştürülüp indirilir; sunucuya istek atılmaz.
  - İçerik: kapak ve gizlilik notu, her analiz için soru, açıklama, vektörel grafik / KPI / tablo, yönetici özeti ve SQL.
  - Grafikler ekrandakiyle aynı ayar kodundan (`chart-option.ts`) sabit baskı temasıyla üretilir (ECharts SSR → SVG → svg2pdf).
  - Türkçe karakterler için IBM Plex Sans gömülür (OFL lisansı `public/fonts/report/OFL.txt`); metin PDF'te aranabilir.
  - Rapor kodu (jsPDF) yalnızca butona basınca yüklenir.
- Soru "Durdur" ile iptal edilebilir. Backend uyuyorsa "uyanıyor" gösterilir ve kendiliğinden yeniden denenir; bu sırada sorulan soru kuyrukta bekler ve sunucu hazır olunca kendiliğinden gönderilir. 90 sn'de yanıt gelmezse neden gösterilir.

## Dil desteği

Arayüz İngilizce açılır; sağ üstteki EN | TR düğmesiyle Türkçeye geçilir ve tercih tarayıcıda saklanır.

- Kaynak metinler Türkçe yazılır ve çeviri anahtarı olarak kalır (`t("…")`); İngilizce karşılıkları `frontend/src/lib/messages-en.ts` içindedir. Değişken içeren cümleler bütün olarak çevrilir (`t("{n} satır", { n })`, içinde öğe olanlar için `rich()`), böylece kelime sırası iki dilde de doğru kalır.
- Sayı, yüzde ve tarih biçimi dile uyar (1.234,5 / 1,234.5; %43,1 / 43.1%; eksende Mn / M).
- Modele giden her istek `language` alanını taşır: İngilizcede açıklama, "yanıtlanamaz" nedeni, sonuç sütunu takma adları ve yönetici özeti İngilizce üretilir; sunucu hata mesajları da dile uyar. Türkçe sistem talimatı değişmez, yalnızca İngilizce için bir not eklenir (değerlendirme sonuçları Türkçe için geçerlidir).
- Dil sayfa yüklenirken bir kez belirlenir, değişince sayfa yenilenir. Bu yüzden uygulama yalnızca tarayıcıda çizilir (zaten DuckDB-WASM ile tamamen istemci tarafında çalışıyor).
- Örnek veri setlerinin içeriği (sütun adları, şehir ve kategori değerleri) Türkçe kalır; başlıklar, açıklamalar ve sözlük önerileri çevrilir.

## Testler

| Katman | Komut | Kapsam |
| --- | --- | --- |
| Backend | `uv run pytest` | 162 test: doğrulayıcı saldırı korpusu, ek tablolarla JOIN ve izin listesi, API ve tablo/ilişki doğrulaması, özet toplulaştırma kuralı (JOIN/UNION dahil), örnek değer, sözlük (Türkçe ekli terim eşleşmesi dahil) ve takip geçmişi sınırları, kod bloğuna sarılı model yanıtı, değerlendirme karşılaştırıcısı, hata temizleme, istek sınırı, arayüz dili (modele giden dil, İngilizce hata mesajları) |
| Frontend birim | `npm test` | 148 test: grafik seçici, tek serili çubukta tek renk, otomatik pano ölçü seçimi, profil, öneri soruları, tablo adı ve ilişki adayları, keşif cümleleri ve plan seçimi, örnek değer adayları, sözlük doğrulama ve saklama, takip bağlamı zinciri, onarım döngüsü, giden istek kaydı, pano deposu (özet güncelleme dahil), backend uyanma izleyicisi, cevap cümlesi, "neden değişti?" (gerçek DuckDB sorgu ağaçlarıyla uygunluk kararları, katkı hesabı, toplam doğrulaması, yarım son dönem uyarısı), veri sağlığı (gerçek DuckDB-WASM ile tarama ve temiz görünüm), dil desteği (arayüzdeki her metnin İngilizce karşılığı, yer tutucu uyumu, kullanılmayan çeviri kalmaması) |
| Uçtan uca | `npm run test:e2e` | 29 senaryo, gerçek Chromium + gerçek DuckDB-WASM (backend taklit edilir): dış istek yok, API aynı alan adından, veri sızıntısı yok, iki tablolu JOIN ve dosya ekleme/çıkarma, model çağrısız keşif, takip soruları, onaylı örnek değerler, iş terimleri sözlüğü, motor kilidi, onarım, özet onayı, pano kalıcılığı, model çağrısız otomatik pano (sonuçtan hesaplanan cümleler), İndir menüsü (CSV, Esc, klavye odağı), PDF rapor indirme, varsayılan İngilizce arayüz ve TR/EN geçişi (sayı biçimi, modele giden dil, kalıcı tercih), "neden değişti?" katkı analizi ve yarım ay uyarısı, yavaş bağlantıda motor indirme ilerlemesi, veri sağlığı düzeltme/geri alma ve modele giden temiz şema, durdurma, uyuyan sunucu, mobil |
| Model | `uv run python scripts/eval_llm.py` | Gerçek Gemini ile 4 veri setinde 36 soru. Model SQL'i gerçek DuckDB'de çalıştırılır ve sonuç, elle yazılmış referans SQL'in sonucuyla otomatik karşılaştırılır (`--values`, `--glossary`, `--no-loop` ile yapılandırma). Ayrıca `eval_followup.py` (takip) ve `eval_join.py` (çok tablo) |

### Model değerlendirmesi (30.11.2026)

Soru seti `scripts/eval_cases.py` dosyasında. 36 sorunun 27'si genel, 9'u bir iş terimine dayanıyor ("riskli müşteri", "net ciro", "sabit gider"…), 2'si veriyle yanıtlanamıyor ("yarın dolar kaç olacak"). Her sorunun elle yazılmış bir referans SQL'i var. Karşılaştırıcı (`compare`, testi `tests/test_eval_compare.py`) sütun adı ve sırasından bağımsız çalışır. Oranın 0–1 ya da yüzde olarak verilmesini ve yuvarlamayı tolere eder. Satır sayısı ve değerler tutmalıdır. Sonuçların hepsi `docs/eval/*.json` dosyalarında.

| Yapılandırma | Toplam | Genel (27) | Sözlük soruları (9) |
| --- | --- | --- | --- |
| Yalın şema (yalnızca sütun adı ve tipi) | 27/36 | 26/27 | 1/9 |
| + onaylı örnek değerler | 27/36 | 26/27 | 1/9 |
| + örnek değerler + sözlük (**tam sistem**) | **34/36** | 26/27 | **8/9** |
| Tam sistem, self-correction kapalı | 35/36 | 26/27 | 9/9 |

- **Sözlüğün etkisi:** sözlük sorularında 1/9 → 8–9/9. Sözlük olmadan model terimi kendisi tanımlıyor ve SQL yine hatasız çalışıyor, yani yanlış cevap fark edilmeden kullanıcıya gidiyor. Örneğin "riskli müşteri" için 31 yerine 1.594 müşteri döndü. "Kampanya dönemi" ise reddedildi.
- **İlk sürümde bulunan hata:** sözlüğün tamamı her soruyla gidiyordu. Model "toplam ciro" sorusuna "net ciro" tanımını uyguladı ve genel sorular 26/27'den 21/27'ye düştü. Artık yalnızca soruda (veya takip zincirinde) geçen terimler gönderiliyor (`relevant_glossary`, Türkçe ekleri tolere eden önek eşleşmesi). Genel sorular yeniden 26/27.
- **Self-correction ablation:** dört yapılandırmada toplam 144 soruda doğrulayıcı geri beslemesi ve çalışma hatası onarımı **bir kez bile devreye girmedi** (0 ek model çağrısı, 0 onarım). Tam sistem ile döngü kapalı arasındaki 1 soruluk fark (m06) koşudan koşuya değişkenliktir. Döngü iki koşuda da hiç çalışmadı. Yani şu anki modelle döngü bir güvenlik ağı olarak duruyor, doğruluğa ölçülebilir bir katkısı yok. Eylülde ise başka bir modelin kesik SQL döndürmesini yakalamıştı (aşağıda). Daha zayıf bir modelle karşılaştırma denendi ama yapılamadı: `gemini-2.5-flash-lite` yeni kullanıcılara kapalı, Gemma modelleri ölçüm günü yoğunluktan yanıt vermedi (503).
- **Kalan hatalar gerçek model hataları:** m03 ("şehir bazında kayıtlı müşteri sayısı") her yapılandırmada gereksiz bir JOIN kuruyor ve sipariş vermemiş müşterileri sayım dışı bırakıyor. m06 bazı koşularda HAVING koşulunu müşteri yerine segment düzeyinde uyguluyor.
- **Sınırlar:** tek bir model ailesi, tek gün, yapılandırma başına tek koşu. Sorular sentetik demo verisi üzerinde ve tek anlamlı yazıldı. Belirsiz soruların nasıl yorumlandığı bu ölçümün konusu değil.

Önceki ölçüm (15.09.2026, 16 soru, yalnızca "SQL çalıştı mı" denetimiyle): 14 doğru sonuç, 1 doğru red, 1 yanlış red ("aylık net kâr"). Örnek değerlerle 15 doğru, 1 doğru red.

Bir model, JSON içinde çift tırnaklı sütun adını kaçıramayıp kesik SQL döndürdü. Çözüm olarak sade adlar tırnaksız yazdırılıyor ve reddedilen turlardan sonra model zinciri kaydırılıyor. Bu hatayı yakalayan iki soru sete eklendi.

## Çalıştırma

```bash
# Docker ile tek komut
GEMINI_API_KEY=... docker compose up --build      # http://localhost:3000

# veya ayrı ayrı
cd backend && uv sync && uv run uvicorn insightflow.main:app --reload   # http://localhost:8000/docs
cd frontend && npm install && npm run dev                                # http://localhost:3000
```

## Canlıya alma

| Katman | Platform | Adres | Ayarlar |
| --- | --- | --- | --- |
| Arayüz | Vercel | https://insightflow-rust.vercel.app | Kök dizin `frontend`, `NEXT_PUBLIC_API_URL=https://insightflow-api-d2gf.onrender.com` (Config) |
| API | Render (Blueprint, Docker) | https://insightflow-api-d2gf.onrender.com | `render.yaml`; `GEMINI_API_KEY` (gizli), `CORS_ORIGINS=https://insightflow-rust.vercel.app` |

Dikkat edilecekler:
- `NEXT_PUBLIC_API_URL` (ya da tercih edilen adıyla `API_UPSTREAM_URL`), `/api/*` vekilinin hedefidir ve **derleme sırasında** okunur; tarayıcıya gönderilmez. Değeri değiştirince Vercel'de yeniden derleme (Redeploy) şart. Tanımsız bırakılırsa vekil `http://localhost:8000`'e iletir; geçersiz bir değer (ör. yer tutucu metin) derlemeyi durdurur.
- Tarayıcı API'yle aynı alan adından konuştuğu için CORS aslında kullanılmıyor; `CORS_ORIGINS` doğrudan erişim için yedek olarak duruyor.
- Render ücretsiz planda uyuduğunda arayüz "Yanıt motoru uyanıyor…" gösterir ve 90 sn boyunca kendiliğinden yeniden dener (`src/lib/health-watch.ts`).
- Yeni Vercel projelerinde **Deployment Protection** varsayılan olarak açık gelir; herkese açık demo için Settings → Deployment Protection'dan kapatılmalı.

**Canlı doğrulama (15.09.2026):** üretim sitesinde headless Chromium ile demo veri seti açıldı ve "Kategori bazında iade oranı nedir?" soruldu.
- Doğru çubuk grafik geldi; tarayıcıda sorgu 9 ms, toplam yanıt 2,4 sn sürdü.
- Onaylı yönetici özeti üretildi.
- Tarayıcı yalnızca kendi alan adı ve API ile konuştu (`/health`, `/sql`, `/summary`); soru isteklerinde veri değeri yoktu.
- **CI** (`.github/workflows/ci.yml`): pytest, lint, tip kontrolü, vitest, production derlemesine karşı Playwright ve iki Docker imajının derlenmesi.

## Yapı

```
frontend/   Next.js 16 + TypeScript + Tailwind + shadcn/ui, DuckDB-WASM, ECharts
  src/lib/data/engine.ts     tarayıcı içi motor (yükle → data tablosu → kilitle)
  src/lib/ask.ts             soru → /sql → tarayıcıda çalıştır → gerekirse /repair
  src/lib/chart-spec.ts      sonuç şekli → grafik tanımı
  src/lib/outbound-log.ts    giden istek kaydı ("Modele ne gitti?")
  e2e/                       Playwright senaryoları
  scripts/benchmark.mjs      tarayıcı performans ölçümü
backend/    FastAPI (Python 3.12, uv)
  src/insightflow/validator.py   AST güvenlik doğrulaması
  src/insightflow/summary.py     yönetici özeti için toplulaştırma kuralı
  src/insightflow/llm.py         Gemini (model zinciri: kota/yoğunlukta sıradakine geçer)
  scripts/                       demo/benchmark verisi, model değerlendirmesi, pandas–DuckDB karşılaştırması
docs/       plan PDF, benchmark sonuçları
```
