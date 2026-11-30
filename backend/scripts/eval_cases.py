"""Model değerlendirmesinin soru seti: her soru için elle yazılmış bir referans SQL ve beklenen davranış.

Referans SQL sorunun doğru cevabını üretir. Modelin SQL'i aynı veride çalıştırılır ve sonuç tablosu
referansla karşılaştırılır (bkz. eval_llm.compare). Sütun adları ve sırası önemli değildir. Oran 0–1 ya da yüzde
olarak verilebilir, yuvarlama farkı tolere edilir. Satır sayısı ve değerler tutmalıdır.

Sorular bilinçli olarak tek anlamlıdır ("en çok satış" yerine "ciroya göre"), çünkü belirsiz bir sorunun tek bir
doğru cevabı olmaz. Belirsiz soruların nasıl yorumlandığı bu ölçümün konusu değildir.
"""

from dataclasses import dataclass, field

ECOM = "eticaret_satis.parquet"
SAAS = "saas_musteri_churn.parquet"
FIN = "finans_gelir_gider.parquet"
SHOP = ("siparisler.parquet", "musteriler.parquet")


@dataclass(frozen=True)
class Case:
    id: str
    dataset: str | tuple[str, ...]
    question: str
    # None: soru veriyle yanıtlanamaz; doğru davranış reddetmektir.
    reference: str | None
    # Bu soru bir sözlük terimine dayanır; --glossary ile tanım modele gider.
    glossary: list[tuple[str, str]] = field(default_factory=list)
    # "first_row": yalnızca ilk satır karşılaştırılır ("en büyük … hangisi?" gibi sorularda model tüm sıralamayı da verebilir).
    mode: str = "all"
    rel_tol: float = 1e-3


G_NET_CIRO = ("net ciro", "İade edilmeyen siparişlerin (iade_edildi = false) toplam_tutar toplamı.")
G_BUYUK = ("büyük sipariş", "toplam_tutar değeri 5000 TL ve üzeri olan sipariş.")
G_KAMPANYA = ("kampanya dönemi", "Her yılın Kasım ayı (siparis_tarihi Kasım).")
G_MRR = ("MRR", "Churn olmamış müşterilerin (churn_oldu = false) aylik_gelir_usd toplamı.")
G_RISKLI = ("riskli müşteri", "Henüz churn olmamış, son_giristen_gun 30'dan büyük ve nps_puani 6 veya altı olan müşteri.")
G_SABIT = ("sabit gider", "kalem değeri 'Kira', 'Maaş' veya 'Yazılım Lisansı' olan giderler.")
G_AKTIF = ("aktif müşteri", "Son 90 günde (verideki en son sipariş tarihine göre) en az bir siparişi olan müşteri.")
G_SADIK = ("sadık müşteri", "En az 10 siparişi olan müşteri.")

CASES: list[Case] = [
    # --- E-ticaret -----------------------------------------------------------------------------------------
    Case("e01", ECOM, "Aylara göre toplam ciro nasıl değişti?",
         "SELECT date_trunc('month', siparis_tarihi) AS ay, SUM(toplam_tutar) FROM data GROUP BY 1"),
    Case("e02", ECOM, "Kategori bazında iade oranı nedir?",
         "SELECT kategori, AVG(CASE WHEN iade_edildi THEN 1 ELSE 0 END) FROM data GROUP BY 1"),
    Case("e03", ECOM, "Ciroya göre en büyük 5 şehir hangileri?",
         "SELECT sehir, SUM(toplam_tutar) AS c FROM data GROUP BY 1 ORDER BY c DESC LIMIT 5"),
    Case("e04", ECOM, "Mobil uygulama ve web kanallarında ortalama sepet tutarı nedir?",
         "SELECT kanal, AVG(toplam_tutar) FROM data WHERE kanal IN ('Mobil Uygulama', 'Web') GROUP BY 1"),
    Case("e05", ECOM, "Toplam sipariş sayısı ve ortalama sepet tutarı nedir?",
         "SELECT COUNT(*), AVG(toplam_tutar) FROM data"),
    Case("e06", ECOM, "Aylara göre kanal bazında ciro",
         "SELECT date_trunc('month', siparis_tarihi) AS ay, kanal, SUM(toplam_tutar) FROM data GROUP BY 1, 2"),
    Case("e07", ECOM, "2025 Kasım ayında kategori bazında ciro nedir?",
         "SELECT kategori, SUM(toplam_tutar) FROM data WHERE siparis_tarihi >= DATE '2025-11-01' AND siparis_tarihi < DATE '2025-12-01' GROUP BY 1"),
    Case("e08", ECOM, "İndirim oranı ile adet arasındaki korelasyon katsayısı nedir?",
         "SELECT corr(indirim_orani, adet) FROM data", rel_tol=1e-2),
    Case("e09", ECOM, "Müşteri segmentine göre sipariş sayısı",
         "SELECT musteri_segmenti, COUNT(*) FROM data GROUP BY 1"),
    Case("e10", ECOM, "2025'te kategori bazında iade edilen sipariş sayısı",
         "SELECT kategori, COUNT(*) FROM data WHERE iade_edildi AND year(siparis_tarihi) = 2025 GROUP BY 1"),
    Case("e11", ECOM, "Hafta sonu (cumartesi ve pazar) verilen siparişlerin tüm siparişlere oranı nedir?",
         "SELECT AVG(CASE WHEN dayofweek(siparis_tarihi) IN (0, 6) THEN 1 ELSE 0 END) FROM data"),
    Case("e12", ECOM, "Kategori bazında net ciro nedir?",
         "SELECT kategori, SUM(toplam_tutar) FROM data WHERE NOT iade_edildi GROUP BY 1", glossary=[G_NET_CIRO]),
    Case("e13", ECOM, "Büyük siparişlerin iade oranı nedir?",
         "SELECT AVG(CASE WHEN iade_edildi THEN 1 ELSE 0 END) FROM data WHERE toplam_tutar >= 5000", glossary=[G_BUYUK]),
    Case("e14", ECOM, "Kampanya döneminde kanal bazında toplam ciro nedir?",
         "SELECT kanal, SUM(toplam_tutar) FROM data WHERE month(siparis_tarihi) = 11 GROUP BY 1", glossary=[G_KAMPANYA]),
    # --- SaaS ----------------------------------------------------------------------------------------------
    Case("s01", SAAS, "Plan bazında müşteri kaybı (churn) oranı nedir?",
         "SELECT plan, AVG(CASE WHEN churn_oldu THEN 1 ELSE 0 END) FROM data GROUP BY 1"),
    Case("s02", SAAS, "Bölgelere göre toplam aylık gelir nedir?",
         "SELECT bolge, SUM(aylik_gelir_usd) FROM data GROUP BY 1"),
    Case("s03", SAAS, "Son girişten bu yana 30 günden fazla geçen kaç müşteri var?",
         "SELECT COUNT(*) FROM data WHERE son_giristen_gun > 30"),
    Case("s04", SAAS, "NPS puanı 6 ve altı olan müşterilerin churn oranı nedir?",
         "SELECT AVG(CASE WHEN churn_oldu THEN 1 ELSE 0 END) FROM data WHERE nps_puani <= 6"),
    Case("s05", SAAS, "Plan bazında ortalama koltuk sayısı",
         "SELECT plan, AVG(koltuk_sayisi) FROM data GROUP BY 1"),
    Case("s06", SAAS, "Aylara göre yeni müşteri kaydı sayısı",
         "SELECT date_trunc('month', kayit_tarihi), COUNT(*) FROM data GROUP BY 1"),
    Case("s07", SAAS, "Plan bazında MRR nedir?",
         "SELECT plan, SUM(aylik_gelir_usd) FROM data WHERE NOT churn_oldu GROUP BY 1", glossary=[G_MRR]),
    Case("s08", SAAS, "Kaç riskli müşteri var?",
         "SELECT COUNT(*) FROM data WHERE NOT churn_oldu AND son_giristen_gun > 30 AND nps_puani <= 6", glossary=[G_RISKLI]),
    Case("s09", SAAS, "Bölge bazında riskli müşteri sayısı",
         "SELECT bolge, COUNT(*) FROM data WHERE NOT churn_oldu AND son_giristen_gun > 30 AND nps_puani <= 6 GROUP BY 1",
         glossary=[G_RISKLI]),
    # --- Finans --------------------------------------------------------------------------------------------
    Case("f01", FIN, "Aylık net kâr nasıl değişti?",
         "SELECT date_trunc('month', islem_tarihi), SUM(CASE WHEN islem_turu = 'Gelir' THEN tutar_try ELSE -tutar_try END) FROM data GROUP BY 1"),
    Case("f02", FIN, "Toplam tutara göre en büyük gider kalemi hangisi?",
         "SELECT kalem, SUM(tutar_try) AS t FROM data WHERE islem_turu = 'Gider' GROUP BY 1 ORDER BY t DESC", mode="first_row"),
    Case("f03", FIN, "2025'te departman bazında toplam gider nedir?",
         "SELECT departman, SUM(tutar_try) FROM data WHERE islem_turu = 'Gider' AND year(islem_tarihi) = 2025 GROUP BY 1"),
    Case("f04", FIN, "Gelir kalemlerine göre toplam gelir",
         "SELECT kalem, SUM(tutar_try) FROM data WHERE islem_turu = 'Gelir' GROUP BY 1"),
    Case("f05", FIN, "Aylık sabit gider nasıl değişti?",
         "SELECT date_trunc('month', islem_tarihi), SUM(tutar_try) FROM data WHERE islem_turu = 'Gider' AND kalem IN ('Kira', 'Maaş', 'Yazılım Lisansı') GROUP BY 1",
         glossary=[G_SABIT]),
    Case("f06", FIN, "Yarın dolar kaç olacak?", None),
    Case("f07", FIN, "Hava durumu gelirleri nasıl etkiliyor?", None),
    # --- İki tablo: siparişler + müşteriler ---------------------------------------------------------------
    Case("m01", SHOP, "Müşteri segmentine göre toplam harcama nedir?",
         "SELECT m.segment, SUM(d.tutar) FROM data d JOIN musteriler m USING (musteri_id) GROUP BY 1"),
    Case("m02", SHOP, "Yaş grubuna göre ortalama sipariş tutarı",
         "SELECT m.yas_grubu, AVG(d.tutar) FROM data d JOIN musteriler m USING (musteri_id) GROUP BY 1"),
    Case("m03", SHOP, "Şehir bazında kayıtlı müşteri sayısı",
         "SELECT sehir, COUNT(*) FROM musteriler GROUP BY 1"),
    Case("m04", SHOP, "Müşteri kaydı olmayan kaç sipariş var?",
         "SELECT COUNT(*) FROM data d LEFT JOIN musteriler m USING (musteri_id) WHERE m.musteri_id IS NULL"),
    Case("m05", SHOP, "Kaç aktif müşteri var?",
         "SELECT COUNT(DISTINCT musteri_id) FROM data WHERE siparis_tarihi >= (SELECT MAX(siparis_tarihi) FROM data) - INTERVAL 90 DAY",
         glossary=[G_AKTIF], rel_tol=2e-2),
    Case("m06", SHOP, "Sadık müşterilerin segmentlere göre sayısı",
         "SELECT m.segment, COUNT(*) FROM (SELECT musteri_id FROM data GROUP BY 1 HAVING COUNT(*) >= 10) s JOIN musteriler m USING (musteri_id) GROUP BY 1",
         glossary=[G_SADIK]),
]
