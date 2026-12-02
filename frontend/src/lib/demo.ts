import type { GlossaryEntry } from "./glossary";
import { t } from "@/lib/i18n";

export interface DemoDataset {
  id: string;
  /** İlk dosya ana tablo (`data`), diğerleri ek tablolar olur. */
  files: string[];
  title: string;
  description: string;
  sample: string;
  /** Kartta gösterilecek kısa etiket (ör. "2 tablo"). */
  badge?: string;
  /** Dosyadaki gerçek satır sayısı (çoklu tabloda toplam). Kartta gösterilir. */
  rows: number;
  /** Gerçek kolon sayısı (çoklu tabloda toplam). */
  columns: number;
  /** Dosya biçimi etiketi. */
  format: string;
  /** Sözlük penceresinde tek tıkla eklenebilen örnek terimler (bu veriye özgü, uydurma değil: sütun ve değerler gerçek). */
  glossary?: GlossaryEntry[];
}

export const DEMO_DATASETS: DemoDataset[] = [
  {
    id: "eticaret",
    files: ["eticaret_satis.parquet"],
    title: t("E-ticaret satışları"),
    description: t("2024–2025 siparişleri: şehir, kategori, kanal, indirim, iade."),
    sample: t("Kasım kampanyası hangi kategoriyi büyüttü?"),
    rows: 26_403,
    columns: 11,
    format: "parquet",
    glossary: [
      { term: t("net ciro"), definition: t("İade edilmeyen siparişlerin (iade_edildi = false) toplam_tutar toplamı.") },
      { term: t("büyük sipariş"), definition: t("toplam_tutar değeri 5000 TL ve üzeri olan sipariş.") },
      { term: t("kampanya dönemi"), definition: t("Her yılın Kasım ayı (siparis_tarihi Kasım).") },
    ],
  },
  {
    id: "saas",
    files: ["saas_musteri_churn.parquet"],
    title: t("SaaS müşteri kaybı"),
    description: t("6.200 müşteri: plan, bölge, destek talebi, NPS, churn."),
    sample: t("Hangi planda müşteri kaybı en yüksek?"),
    rows: 6_200,
    columns: 11,
    format: "parquet",
    glossary: [
      { term: "MRR", definition: t("Churn olmamış müşterilerin (churn_oldu = false) aylik_gelir_usd toplamı.") },
      { term: t("riskli müşteri"), definition: t("Henüz churn olmamış, son_giristen_gun 30'dan büyük ve nps_puani 6 veya altı olan müşteri.") },
    ],
  },
  {
    id: "finans",
    files: ["finans_gelir_gider.parquet"],
    title: t("Gelir & gider"),
    description: t("Departman ve kalem bazında iki yıllık işlem kayıtları."),
    sample: t("Aylık net kâr nasıl değişti?"),
    rows: 1_068,
    columns: 6,
    format: "parquet",
    glossary: [
      { term: t("net kâr"), definition: t("islem_turu 'Gelir' olan tutar_try toplamı eksi islem_turu 'Gider' olan tutar_try toplamı.") },
      { term: t("sabit gider"), definition: t("kalem değeri 'Kira', 'Maaş' veya 'Yazılım Lisansı' olan giderler.") },
    ],
  },
  {
    id: "magaza",
    files: ["siparisler.parquet", "musteriler.parquet"],
    title: t("Siparişler + müşteriler"),
    description: t("13.530 sipariş ve 1.500 müşteri, musteri_id ile birleşiyor."),
    sample: t("Hangi segmentteki müşteriler en çok harcıyor?"),
    badge: t("2 tablo"),
    rows: 15_030,
    columns: 11,
    format: "parquet ×2",
    glossary: [
      { term: t("aktif müşteri"), definition: t("Son 90 günde (verideki en son sipariş tarihine göre) en az bir siparişi olan müşteri.") },
      { term: t("sadık müşteri"), definition: t("En az 10 siparişi olan müşteri.") },
    ],
  },
];

/** Hazır setlerdeki toplam satır — boş durumda "elinin altındaki veri" ölçüsü. */
export const DEMO_TOTAL_ROWS = DEMO_DATASETS.reduce((sum, d) => sum + d.rows, 0);

/** Demo setleri arayüzde başlıklarıyla açılır; sözlük önerileri başlıktan bulunur. */
export function demoGlossary(datasetName: string): GlossaryEntry[] {
  return DEMO_DATASETS.find((d) => d.title === datasetName)?.glossary ?? [];
}

export async function fetchDemoFiles(demo: DemoDataset): Promise<File[]> {
  return Promise.all(
    demo.files.map(async (name) => {
      const res = await fetch(`/demo/${name}`);
      if (!res.ok) throw new Error(t("Demo veri seti indirilemedi ({status}).", { status: res.status }));
      return new File([await res.blob()], name);
    }),
  );
}
